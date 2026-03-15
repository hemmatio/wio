import { mkdir, readFile, writeFile, copyFile, appendFile } from "fs/promises";
import { join } from "path";
import {
  printError,
  printInfo,
  printSuccess,
  c,
} from "../helpers/pretty_print";
import { describeError, formatError, getErrnoCode } from "../helpers/errors";
import {
  readWioConfig,
  writeWioConfig,
  CONFIG_FILE_NAME,
  type WioConfig,
} from "../helpers/config";
import { getAuthToken, fetchWithAuth } from "../helpers/authentication";
import { msg } from "../helpers/messages";
import { validateProjectName, getBaseName } from "../helpers/utils";
import { styledInput, prompt } from "../helpers/input";
import { API_URL } from "../helpers/constants";
import { exists, yamlStringify, getScriptDir } from "../helpers/runtime";

// ---------------------------------------------------------------------------
// wio init [name]
// ---------------------------------------------------------------------------

export async function runInit(args: string[]): Promise<void> {
  let projectName = args.find((a) => !a.startsWith("-")) ?? "";

  if (!projectName) {
    if (process.stdin.isTTY) {
      projectName = await styledInput("", { message: "Project name" });
      if (!projectName) {
        printError("Error: project name is required");
        process.exit(1);
      }
    } else {
      printError("Error: project name is required");
      printError("Usage: wio init <projectName>");
      process.exit(1);
    }
  }

  const validationError = validateProjectName(projectName);
  if (validationError) {
    printError(`Error: ${validationError}`);
    process.exit(1);
  }

  const cwd = process.cwd();
  const useCurrentDir = projectName === ".";
  const targetDir = useCurrentDir ? cwd : projectName;
  const displayName = useCurrentDir
    ? getBaseName(cwd) || "project"
    : projectName;

  try {
    if (useCurrentDir) {
      if (await exists(`${cwd}/${CONFIG_FILE_NAME}`)) {
        printError(
          `Error: ${CONFIG_FILE_NAME} already exists in this directory`,
        );
        process.exit(1);
      }
    } else {
      if (await exists(projectName)) {
        printError(`Project ${projectName} already exists`);
        process.exit(1);
      }
      await mkdir(projectName);
    }

    const scriptDir = getScriptDir(import.meta);
    const agents_md = await readFile(`${scriptDir}/../AGENTS.sample.md`);
    await writeFile(`${targetDir}/AGENTS.md`, agents_md);
    await copyFile(`${targetDir}/AGENTS.md`, `${targetDir}/CLAUDE.md`);
    await copyFile(`${targetDir}/AGENTS.md`, `${targetDir}/GEMINI.md`);

    const index_html = await readFile(`${scriptDir}/../index.sample.html`);
    await writeFile(`${targetDir}/index.html`, index_html);

    const config: WioConfig = { name: displayName };
    await writeFile(
      `${targetDir}/${CONFIG_FILE_NAME}`,
      await yamlStringify(config),
    );

    const projectPath = useCurrentDir ? cwd : join(cwd, projectName);
    const cdHint = useCurrentDir
      ? "You're already in this directory — start building."
      : `Run: cd ${projectName} to navigate and start building.`;
    printSuccess(
      `Project ${displayName} initialized at ${projectPath}. ${cdHint}`,
    );
  } catch (err) {
    const code = getErrnoCode(err);
    const rawMsg = formatError(err);
    if (code === "EACCES") {
      printError("Permission denied. Cannot create project directory.");
    } else if (
      code === "ENOENT" &&
      (rawMsg.includes("AGENTS.sample.md") ||
        rawMsg.includes("index.sample.html"))
    ) {
      printError("Cannot find sample files. Reinstall wio.");
    } else {
      printError(describeError(err));
    }
    process.exit(1);
  }
}

// ---------------------------------------------------------------------------
// wio link <site-name>
// ---------------------------------------------------------------------------

export async function runLink(args: string[]): Promise<void> {
  const siteName = args.find((a) => !a.startsWith("-")) ?? "";

  if (!siteName) {
    printError("Error: site name is required");
    printError("Usage: wio link <site-name>");
    process.exit(1);
  }

  const validationError = validateProjectName(siteName);
  if (validationError) {
    printError(`Invalid site name "${siteName}"`);
    printError(
      "Names must be 1–32 chars, lowercase letters, numbers, and hyphens only.",
    );
    process.exit(1);
  }

  // Auth required before anything else
  const token = await getAuthToken();
  if (!token) {
    msg.notLoggedIn();
    process.exit(1);
  }

  const cwd = process.cwd();

  if (await exists(`${cwd}/${CONFIG_FILE_NAME}`)) {
    if (!process.stdin.isTTY) {
      printError(`${CONFIG_FILE_NAME} already exists. Aborting.`);
      process.exit(1);
    }
    const answer = await prompt(
      `${CONFIG_FILE_NAME} already exists. Override? (y/N) `,
    );
    if (answer.toLowerCase() !== "y") {
      printInfo("Aborted.");
      process.exit(0);
    }
  }

  printInfo(`Linking to ${siteName}...`);
  printInfo("");

  // Fetch manifest — proves site exists and caller is the owner
  let remoteFiles: Record<string, string>;
  try {
    const response = await fetchWithAuth(
      `${API_URL}/api/site/${siteName}/manifest`,
    );
    if (response.status === 404) {
      printError(`Site "${siteName}" not found`);
      printError("Run wio init <name> to create it.");
      process.exit(1);
    }
    if (response.status === 403) {
      printError(`You do not own site "${siteName}"`);
      process.exit(1);
    }
    if (!response.ok) {
      printError(`Server error: ${response.status}`);
      process.exit(1);
    }
    const body = (await response.json()) as { files: Record<string, string> };
    remoteFiles = body.files ?? {};
  } catch {
    msg.networkError();
    process.exit(1);
  }

  // Write complete wio.yaml: name + auth + manifest
  const config: WioConfig = {
    name: siteName,
    auth: { token },
    manifest: { files: remoteFiles },
  };
  await writeWioConfig(config);
  printSuccess(`  ✓ ${CONFIG_FILE_NAME} created`);
  printSuccess(`  ✓ project linked`);

  // Create agent instruction files from the sample
  try {
    const scriptDir = getScriptDir(import.meta);
    const agentsMd = await readFile(`${scriptDir}/../AGENTS.sample.md`);
    await writeFile(`${cwd}/AGENTS.md`, agentsMd);
    await copyFile(`${cwd}/AGENTS.md`, `${cwd}/CLAUDE.md`);
    await copyFile(`${cwd}/AGENTS.md`, `${cwd}/GEMINI.md`);
    printSuccess(`  ✓ AGENTS.md, CLAUDE.md, GEMINI.md created`);
  } catch {
    // Non-fatal: sample file may not be present in all install methods
  }

  // Append wio.yaml to .gitignore if inside a git repo
  if (await exists(`${cwd}/.git`)) {
    const gitignorePath = `${cwd}/.gitignore`;
    let alreadyIgnored = false;
    if (await exists(gitignorePath)) {
      const content = await readFile(gitignorePath, "utf8");
      alreadyIgnored = content
        .split("\n")
        .some((l) => l.trim() === CONFIG_FILE_NAME);
    }
    if (!alreadyIgnored) {
      await appendFile(gitignorePath, `\n${CONFIG_FILE_NAME}\n`);
      printSuccess(`  ✓ ${CONFIG_FILE_NAME} added to .gitignore`);
    }
  }

  printInfo("");
  printInfo(`  Next →  wio pull`);
  printInfo(`          wio push`);
}

// ---------------------------------------------------------------------------
// wio status
// ---------------------------------------------------------------------------

export async function runStatus(): Promise<void> {
  const cwd = process.cwd();
  const [hasConfig, hasIndexHtml, hasAgentsMd] = await Promise.all([
    exists(`${cwd}/${CONFIG_FILE_NAME}`),
    exists(`${cwd}/index.html`),
    exists(`${cwd}/AGENTS.md`),
  ]);
  let config;
  try {
    config = await readWioConfig();
  } catch (err) {
    printInfo(`${c.blue("Project status")} — ${cwd}`);
    printInfo(
      `  ${hasConfig ? c.green("✓") : c.red("✗")} ${CONFIG_FILE_NAME} (invalid or unreadable)`,
    );
    printInfo(`  ${hasIndexHtml ? c.green("✓") : c.red("✗")} index.html`);
    printInfo(`  ${hasAgentsMd ? c.green("✓") : c.red("✗")} AGENTS.md`);
    printError(describeError(err));
    return;
  }
  const isLoggedIn = Boolean(config.auth?.token);

  printInfo(`${c.blue("Project status")} — ${cwd}`);
  printInfo(
    `  ${hasConfig ? c.green("✓") : c.red("✗")} ${CONFIG_FILE_NAME}${hasConfig && config.name ? ` (${config.name})` : ""}`,
  );
  printInfo(`  ${hasIndexHtml ? c.green("✓") : c.red("✗")} index.html`);
  printInfo(`  ${hasAgentsMd ? c.green("✓") : c.red("✗")} AGENTS.md`);
  printInfo(
    `  ${isLoggedIn ? c.green("✓") : c.red("✗")} Logged in${isLoggedIn ? ` as ${config.auth?.tag ?? "?"}` : ""}`,
  );
}
