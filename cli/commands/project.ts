import { exists, mkdir, readFile, writeFile } from "fs/promises";
import { YAML } from "bun";
import { printError, printInfo, printSuccess } from "../helpers/pretty_print";
import {
  readWioConfig,
  CONFIG_FILE_NAME,
  type WioConfig,
} from "../helpers/config";
import { fetchWithAuth } from "../helpers/authentication";
import {
  exitOrReturn,
  validateProjectName,
  getBaseName,
} from "../helpers/utils";
import { styledInput } from "../helpers/input";
import { API_URL, MAX_ARCHIVE_SIZE } from "../helpers/constants";

export async function runInit(
  args: string[],
  interactive: boolean,
): Promise<void> {
  let projectName = args.find((a) => !a.startsWith("-"))?.trim() ?? "";

  if (!projectName) {
    if (process.stdin.isTTY) {
      projectName = await styledInput("", { message: "Project name" });
      if (!projectName) {
        printError("Error: project name is required");
        exitOrReturn(1, interactive);
        return;
      }
    } else {
      printError("Error: project name is required (non-interactive mode)");
      printError("Usage: wio init <projectName>");
      exitOrReturn(1, interactive);
      return;
    }
  }

  const validationError = validateProjectName(projectName);
  if (validationError) {
    printError(`Error: ${validationError}`);
    exitOrReturn(1, interactive);
    return;
  }

  const cwd = process.cwd();
  const useCurrentDir = projectName === ".";
  const targetDir = useCurrentDir ? cwd : projectName;
  const displayName = useCurrentDir
    ? getBaseName(cwd) || "project"
    : projectName;

  if (useCurrentDir) {
    if (await exists(`${cwd}/${CONFIG_FILE_NAME}`)) {
      printError(`Error: ${CONFIG_FILE_NAME} already exists in this directory`);
      exitOrReturn(1, interactive);
      return;
    }
  } else {
    if (await exists(projectName)) {
      printError(`Project ${projectName} already exists`);
      exitOrReturn(1, interactive);
      return;
    }
    await mkdir(projectName);
  }

  const agents_md = await readFile(`${import.meta.dir}/../AGENTS.sample.md`);
  await writeFile(`${targetDir}/AGENTS.md`, agents_md);

  const config: WioConfig = { name: displayName };
  await writeFile(
    `${targetDir}/${CONFIG_FILE_NAME}`,
    YAML.stringify(config, null, 2),
  );

  printSuccess(
    `Project ${displayName} initialized successfully! Feel free to navigate to the project directory and start building.`,
  );
}

export async function runPush(interactive: boolean): Promise<void> {
  const cwd = process.cwd();
  const config = await readWioConfig();
  if (!config.name) {
    printError(`No name found in ${CONFIG_FILE_NAME}`);
    exitOrReturn(1, interactive);
    return;
  }

  if (!config.auth?.token) {
    printError("You are not logged in. Run: wio login <user-tag>");
    exitOrReturn(1, interactive);
    return;
  }

  const projectName = config.name;

  printInfo(`Pushing ${projectName} to remote...`);
  printInfo(`Scanning project files...`);

  const glob = new Bun.Glob("**/*");
  const files: Record<string, ArrayBuffer> = {};

  for await (const path of glob.scan({ cwd, onlyFiles: true })) {
    files[path] = await Bun.file(`${cwd}/${path}`).arrayBuffer();
  }

  const archive = new Bun.Archive(files, { compress: "gzip", level: 9 });
  const blob = await archive.blob();

  if (blob.size > MAX_ARCHIVE_SIZE) {
    printError(
      `Archive exceeds the ${MAX_ARCHIVE_SIZE / 1024 / 1024} MB limit`,
    );
    exitOrReturn(1, interactive);
    return;
  }

  printInfo(`Sending to server...`);

  const formData = new FormData();
  formData.append("name", projectName);
  formData.append("archive", blob, `${projectName}.tar.gz`);

  try {
    const response = await fetchWithAuth(`${API_URL}/api/site`, {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      printError(`Server error: ${response.status} ${response.statusText}`);
      exitOrReturn(1, interactive);
      return;
    }

    const result = (await response.json()) as { url?: string };
    const urlLine =
      typeof result.url === "string" ? `\n  Live at: ${result.url}` : "";
    printSuccess(`Push successful!${urlLine}`);
  } catch (err) {
    printError(`Failed to connect to server: ${(err as Error).message}`);
    exitOrReturn(1, interactive);
    return;
  }
}

export async function runStatus(): Promise<void> {
  const cwd = process.cwd();
  const [hasConfig, hasIndexHtml, hasAgentsMd] = await Promise.all([
    exists(`${cwd}/${CONFIG_FILE_NAME}`),
    exists(`${cwd}/index.html`),
    exists(`${cwd}/AGENTS.md`),
  ]);
  const config = await readWioConfig();
  const isLoggedIn = Boolean(config.auth?.token);

  printInfo(`Project status — ${cwd}`);
  printInfo(
    `  ${hasConfig ? "✓" : "✗"} ${CONFIG_FILE_NAME}${hasConfig && config.name ? ` (${config.name})` : ""}`,
  );
  printInfo(`  ${hasIndexHtml ? "✓" : "✗"} index.html`);
  printInfo(`  ${hasAgentsMd ? "✓" : "✗"} AGENTS.md`);
  printInfo(
    `  ${isLoggedIn ? "✓" : "✗"} Logged in${isLoggedIn ? ` as ${config.auth?.tag ?? "?"}` : ""}`,
  );
}
