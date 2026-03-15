import { writeFile, mkdir } from "fs/promises";
import { dirname, join } from "path";
import { select } from "@inquirer/prompts";
import {
  printError,
  printInfo,
  printSuccess,
  c,
} from "../helpers/pretty_print";
import { describeError } from "../helpers/errors";
import {
  readWioConfig,
  writeWioConfig,
  CONFIG_FILE_NAME,
} from "../helpers/config";
import { fetchWithAuth, getAuthToken } from "../helpers/authentication";
import { API_URL, MAX_ARCHIVE_SIZE } from "../helpers/constants";
import {
  globFiles,
  readFileAsBuffer,
  createArchive,
  readArchiveFiles,
} from "../helpers/runtime";
import { padRight } from "../helpers/display";
import { msg } from "../helpers/messages";

// ---------------------------------------------------------------------------
// wio push
// ---------------------------------------------------------------------------

export async function runPush(): Promise<void> {
  const cwd = process.cwd();
  let config;
  try {
    config = await readWioConfig();
  } catch (err) {
    printError(describeError(err));
    process.exit(1);
  }

  if (!config.name) {
    printError(`No name found in ${CONFIG_FILE_NAME}`);
    process.exit(1);
  }

  if (!config.auth?.token) {
    msg.notLoggedIn();
    process.exit(1);
  }

  const projectName = config.name;

  printInfo(`Pushing ${projectName} to remote...`);
  printInfo(`Scanning project files...`);

  const allPaths = await globFiles(cwd, "**/*");
  const filePaths = allPaths.filter((p) => p !== CONFIG_FILE_NAME);
  const files: Record<string, ArrayBuffer> = {};

  for (const path of filePaths) {
    files[path] = await readFileAsBuffer(`${cwd}/${path}`);
  }

  // Compute per-file SHA-256 hashes for wio diff
  const manifestFiles: Record<string, string> = {};
  for (const [path, buffer] of Object.entries(files)) {
    const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    manifestFiles[path] = hashArray
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  const blob = await createArchive(files);

  if (blob.size > MAX_ARCHIVE_SIZE) {
    printError(
      `Archive exceeds the ${MAX_ARCHIVE_SIZE / 1024 / 1024} MB limit`,
    );
    process.exit(1);
  }

  printInfo(`Sending to server...`);

  const formData = new FormData();
  formData.append("name", projectName);
  formData.append("manifest", JSON.stringify(manifestFiles));
  formData.append("archive", blob, `${projectName}.tar.gz`);

  try {
    const response = await fetchWithAuth(`${API_URL}/api/site`, {
      method: "POST",
      body: formData,
    });

    const result = (await response.json()) as { site?: string; error?: string };
    if (!response.ok) {
      printError(
        `Server error: ${response.status} ${result.error || response.statusText}`,
      );
      process.exit(1);
    }

    const urlLine =
      typeof result.site === "string"
        ? `\n  Live at: https://${result.site}.wio.onl`
        : "";
    printSuccess(`Push successful!${urlLine}`);

    // Save manifest to wio.yaml so wio diff can compare later
    config.manifest = { files: manifestFiles };
    await writeWioConfig(config);
  } catch (err) {
    printError(describeError(err));
    process.exit(1);
  }
}

// ---------------------------------------------------------------------------
// wio pull
// ---------------------------------------------------------------------------

export async function runPull(): Promise<void> {
  let config;
  try {
    config = await readWioConfig();
  } catch (err) {
    printError(describeError(err));
    process.exit(1);
  }

  if (!config.name) {
    msg.noConfig();
    process.exit(1);
  }

  if (!(await getAuthToken())) {
    msg.notLoggedIn();
    process.exit(1);
  }

  const siteName = config.name;
  const cwd = process.cwd();

  let archiveBuffer: ArrayBuffer;
  let remoteFiles: Record<string, string>;
  try {
    const [archiveRes, manifestRes] = await Promise.all([
      fetchWithAuth(`${API_URL}/api/site/${siteName}/files`),
      fetchWithAuth(`${API_URL}/api/site/${siteName}/manifest`),
    ]);
    if (archiveRes.status === 404) {
      printError(`Site "${siteName}" not found`);
      printError("Run wio push to deploy it first.");
      process.exit(1);
    }
    if (!archiveRes.ok) {
      printError(`Server error: ${archiveRes.status}`);
      process.exit(1);
    }
    archiveBuffer = await archiveRes.arrayBuffer();
    const body = (await manifestRes.json()) as {
      files: Record<string, string>;
    };
    remoteFiles = body.files ?? {};
  } catch {
    msg.networkError();
    process.exit(1);
  }

  // Parse archive in memory
  const remoteFileMap = await readArchiveFiles(archiveBuffer);

  // Compute local hashes for files present in remote manifest
  const toAdd: string[] = [];
  const conflicts: string[] = [];
  for (const [path, remoteHash] of Object.entries(remoteFiles)) {
    const filePath = join(cwd, path);
    let localHash: string | null = null;
    try {
      const buf = await readFileAsBuffer(filePath);
      const hashBuf = await crypto.subtle.digest("SHA-256", buf);
      localHash = Array.from(new Uint8Array(hashBuf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    } catch {
      // file doesn't exist locally
    }
    if (localHash === null) {
      toAdd.push(path);
    } else if (localHash !== remoteHash) {
      conflicts.push(path);
    }
  }

  if (toAdd.length === 0 && conflicts.length === 0) {
    printSuccess("  ✓ Already up to date");
    return;
  }

  // Summarise
  const parts = [];
  if (toAdd.length) parts.push(`${toAdd.length} to add`);
  if (conflicts.length) parts.push(`${conflicts.length} changed`);
  printInfo(`  Pulling ${siteName}...  ${parts.join(", ")}`);
  printInfo("");

  // Decide which remote files to write
  let toWrite: string[];

  if (!process.stdin.isTTY || conflicts.length === 0) {
    // Non-interactive or nothing to resolve — take all remote files
    toWrite = [...toAdd, ...conflicts];
  } else {
    const mode = await select({
      message: "How do you want to proceed?",
      choices: [
        {
          name: "Replace all  — overwrite local with remote",
          value: "replace",
        },
        { name: "Merge        — choose per changed file", value: "merge" },
        { name: "Abort", value: "abort" },
      ],
    });

    if (mode === "abort") {
      printInfo("Aborted.");
      process.exit(0);
    }

    if (mode === "replace") {
      toWrite = [...toAdd, ...conflicts];
    } else {
      // merge: auto-add new files, prompt for each conflict
      toWrite = [...toAdd];
      printInfo("");
      for (const path of conflicts) {
        const choice = await select({
          message: `  ${c.blue("~")} ${path}`,
          choices: [
            { name: "use remote", value: "remote" },
            { name: "keep local", value: "local" },
          ],
        });
        if (choice === "remote") toWrite.push(path);
      }
    }
  }

  // Write selected files
  for (const path of toWrite) {
    const buf = remoteFileMap.get(path);
    if (!buf) continue;
    const filePath = join(cwd, path);
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, Buffer.from(buf));
  }

  config.manifest = { files: remoteFiles };
  await writeWioConfig(config);

  printInfo("");
  printSuccess(`  ✓ ${toWrite.length} files written`);
  printSuccess(`  ✓ config updated    ${CONFIG_FILE_NAME}`);
  printInfo("");
  printInfo("  Next →  wio diff");
}

// ---------------------------------------------------------------------------
// wio diff
// ---------------------------------------------------------------------------

export async function runDiff(): Promise<void> {
  let config;
  try {
    config = await readWioConfig();
  } catch (err) {
    printError(describeError(err));
    process.exit(1);
  }

  if (!config.name) {
    msg.noConfig();
    process.exit(1);
  }

  const cwd = process.cwd();

  // Build current local file map with SHA-256 hashes
  const localPaths = (await globFiles(cwd, "**/*")).filter(
    (p) => p !== CONFIG_FILE_NAME,
  );
  const localFiles: Record<string, string> = {};
  for (const path of localPaths) {
    const buffer = await readFileAsBuffer(`${cwd}/${path}`);
    const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    localFiles[path] = hashArray
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  // Resolve the last-deployed manifest: local first, then server fallback
  let remoteFiles: Record<string, string> | null =
    config.manifest?.files ?? null;

  if (!remoteFiles) {
    const token = await getAuthToken();
    if (token) {
      try {
        const response = await fetchWithAuth(
          `${API_URL}/api/site/${config.name}/manifest`,
        );
        if (response.ok) {
          const body = (await response.json()) as {
            files: Record<string, string>;
          };
          remoteFiles = body.files ?? null;
        }
      } catch {
        // Treat as never deployed
      }
    }
  }

  if (!remoteFiles) {
    msg.noPreviousDeploy();
    return;
  }

  const added: string[] = [];
  const modified: string[] = [];
  const removed: string[] = [];

  for (const [path, hash] of Object.entries(localFiles)) {
    if (!(path in remoteFiles)) {
      added.push(path);
    } else if (remoteFiles[path] && hash !== remoteFiles[path]) {
      modified.push(path);
    }
  }
  for (const path of Object.keys(remoteFiles)) {
    if (!(path in localFiles)) {
      removed.push(path);
    }
  }

  if (added.length === 0 && modified.length === 0 && removed.length === 0) {
    printInfo("No changes since last deploy.");
    return;
  }

  printInfo("  Changes since last deploy");
  printInfo(`  ${c.dim("──────────────────────────")}`);
  printInfo("");
  for (const f of added) printSuccess(`  + ${f}`);
  for (const f of modified) printInfo(`  ${c.blue("~")} ${f}`);
  for (const f of removed) printError(`  - ${f}`);
  printInfo("");
  printInfo("  Run wio push to deploy these changes.");
}

// ---------------------------------------------------------------------------
// wio list
// ---------------------------------------------------------------------------

interface SiteEntry {
  name: string;
  status: string;
  url: string;
  lastPushed: string;
}

export async function runList(args: string[]): Promise<void> {
  const jsonMode = args.includes("--json");

  const token = await getAuthToken();
  if (!token) {
    msg.notLoggedIn();
    process.exit(1);
  }

  let sites: SiteEntry[];
  try {
    const response = await fetchWithAuth(`${API_URL}/api/sites`);
    if (!response.ok) {
      printError(`Server error: ${response.status}`);
      process.exit(1);
    }
    sites = (await response.json()) as SiteEntry[];
  } catch {
    msg.networkError();
    process.exit(1);
  }

  if (jsonMode) {
    console.log(JSON.stringify(sites, null, 2));
    return;
  }

  if (sites.length === 0) {
    printInfo("  No sites yet.");
    printInfo("    Run wio init <name> to create your first site.");
    return;
  }

  // Try to get the tag suffix for the header
  let tagSuffix = "";
  try {
    const cfg = await readWioConfig();
    const tag = cfg.auth?.tag ?? "";
    tagSuffix = tag.length >= 4 ? `···${tag.slice(-4)}` : tag;
  } catch {
    // ignore
  }

  const header = `  ${sites.length} site${sites.length === 1 ? "" : "s"}${tagSuffix ? `  tag ${tagSuffix}` : ""}`;
  printInfo(header);
  printInfo(
    `  ${c.dim("─────────────────────────────────────────────────────")}`,
  );

  const nameWidth = Math.max(...sites.map((s) => s.name.length), 4);
  const statusWidth = 7; // "offline".length

  for (const site of sites) {
    const isLive = site.status === "live";
    const statusLabel = padRight(site.status, statusWidth);
    const statusStr = isLive ? c.green(statusLabel) : c.dim(statusLabel);
    const urlStr = c.blue(site.url);
    const ago = c.dim(formatAgo(site.lastPushed));
    const name = padRight(site.name, nameWidth);
    console.log(`  ${name}  ${statusStr}  ${urlStr}  ${ago}`);
  }

  printInfo(
    `  ${c.dim("─────────────────────────────────────────────────────")}`,
  );
}

function formatAgo(isoDate: string): string {
  const diff = Date.now() - new Date(isoDate).getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  return `${weeks}w ago`;
}
