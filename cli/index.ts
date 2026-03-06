#!/usr/bin/env bun
import { exists, mkdir, readFile, unlink, writeFile } from "fs/promises";
import { YAML } from "bun";
import {
  CONFIG_FILE_NAME,
  readWioConfig,
  writeWioConfig,
  type WioConfig,
} from "./helpers/config";
import { fetchWithAuth } from "./helpers/authentication";

const API_URL = "https://wio.onl";
const MAX_ARCHIVE_SIZE = 50 * 1024 * 1024;

const c = {
  blueLight: (text: string) => `\x1b[94m${text}\x1b[0m`,
  blue: (text: string) => `\x1b[34m${text}\x1b[0m`,
  dim: (text: string) => `\x1b[2m${text}\x1b[0m`,
};

const logo = `
${c.blueLight(`╭───────────────────────────╮`)}
${c.blueLight(`│`)}  ${c.blue(`██╗    ██╗██╗ ██████╗`)}  ${c.blueLight(`  │`)}
${c.blueLight(`│`)}  ${c.blue(`██║    ██║██║██╔═══██╗`)} ${c.blueLight(`  │`)}
${c.blueLight(`│`)}  ${c.blue(`██║ █╗ ██║██║██║   ██║`)} ${c.blueLight(`  │`)}
${c.blueLight(`│`)}  ${c.blue(`██║███╗██║██║██║   ██║`)} ${c.blueLight(`  │`)}
${c.blueLight(`│`)}  ${c.blue(`╚███╔███╔╝██║╚██████╔╝`)} ${c.blueLight(`  │`)}
${c.blueLight(`│`)}  ${c.blue(` ╚══╝╚══╝ ╚═╝ ╚═════╝`)}  ${c.blueLight(`  │`)}
${c.blueLight(`╰───────────────────────────╯`)}
${c.dim(`     Backend-as-a-service for low-code developers`)}
`;

function printLogo() {
  console.log(`${logo}`);
}

function validateProjectName(name: string): string | null {
  if (name === ".") return null;
  const trimmed = name.trim();
  if (!trimmed) return "Project name cannot be empty.";
  if (trimmed !== name)
    return "Project name cannot have leading or trailing spaces.";
  if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    return "Project name can only contain letters, numbers, hyphens, and underscores.";
  }
  if (/^-/.test(trimmed)) return "Project name cannot start with a hyphen.";
  if (trimmed.length > 50)
    return "Project name must be 50 characters or fewer.";
  return null;
}

function getBaseName(path: string): string {
  const normalized = path.replace(/[\\/]+$/, "");
  const parts = normalized.split(/[\\/]/);
  return parts[parts.length - 1] ?? "";
}

async function prompt(question: string): Promise<string> {
  const answer = globalThis.prompt?.(question) ?? "";
  return answer.trim();
}

function wantsHelp(args: string[]): boolean {
  return args.includes("--help") || args.includes("-h");
}

function showHelp() {
  printLogo();
  console.log(`Usage: wio <command> [options]

Commands:
  init [project_name]  Create a new Wio project
  push                 Deploy project to remote
  login <user-tag>     Authenticate and store token in wio.yaml
  remove, rm [-f]      Remove wio.yaml and AGENTS.md from current directory
  status               Show project status
  help                 Show this help message

Examples:
  wio init my-app
  wio init .
  wio login your-tag
  wio push
  wio status
  wio remove -f

Visit https://wio.onl for more information.
`);
}

async function runLogin(args: string[]): Promise<void> {
  const tag = args[0]?.trim();
  if (!tag) {
    console.error("Error: user tag is required");
    console.error("Usage: wio login <user-tag>");
    process.exit(1);
  }

  const response = await fetch(`${API_URL}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tag }),
  });

  if (!response.ok) {
    console.error("Unauthorized: user tag not recognized");
    process.exit(1);
  }

  const body = (await response.json()) as { token?: string };
  const config = await readWioConfig();
  config.auth = {
    ...(config.auth ?? {}),
    token: body.token,
  };
  await writeWioConfig(config);
  console.log(`Login successful. Token saved to ${CONFIG_FILE_NAME}.`);
}

async function runPush(): Promise<void> {
  const cwd = process.cwd();
  const config = await readWioConfig();
  if (!config.name) {
    console.error(`No name found in ${CONFIG_FILE_NAME}`);
    process.exit(1);
  }

  const project_name = config.name;

  console.log(`Pushing ${project_name} to remote...`);
  console.log(`Scanning project files...`);

  // Scan for all files in the project directory
  const glob = new Bun.Glob("**/*");
  const files: Record<string, ArrayBuffer> = {};

  for await (const path of glob.scan({ cwd, onlyFiles: true })) {
    files[path] = await Bun.file(`${cwd}/${path}`).arrayBuffer();
  }

  const archive = new Bun.Archive(files, { compress: "gzip", level: 9 });
  const blob = await archive.blob();

  if (blob.size > MAX_ARCHIVE_SIZE) {
    console.error(
      `Archive exceeds the ${MAX_ARCHIVE_SIZE / 1024 / 1024} MB limit`,
    );
    process.exit(1);
  }

  console.log(`Sending to server...`);

  const formData = new FormData();
  formData.append("name", project_name);
  formData.append("archive", blob, `${project_name}.tar.gz`);

  try {
    const response = await fetchWithAuth(`${API_URL}/api/site`, {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      console.error(`Server error: ${response.status} ${response.statusText}`);
      process.exit(1);
    }

    const result = await response.json();
    console.log("Push successful!", result);
  } catch (err) {
    console.error("Failed to connect to server:", (err as Error).message);
    process.exit(1);
  }
}

async function runInit(args: string[]): Promise<void> {
  let project_name = args.find((a) => !a.startsWith("-"))?.trim() ?? "";

  if (!project_name) {
    if (process.stdin.isTTY) {
      project_name = await prompt("Project name: ");
      if (!project_name) {
        console.error("Error: project name is required");
        process.exit(1);
      }
    } else {
      console.error("Error: project name is required (non-interactive mode)");
      console.error("Usage: wio init <project_name>");
      process.exit(1);
    }
  }

  const validationError = validateProjectName(project_name);
  if (validationError) {
    console.error(`Error: ${validationError}`);
    process.exit(1);
  }

  const cwd = process.cwd();
  const useCurrentDir = project_name === ".";
  const targetDir = useCurrentDir ? cwd : project_name;
  const displayName = useCurrentDir ? getBaseName(cwd) || "project" : project_name;

  if (useCurrentDir) {
    if (await exists(`${cwd}/${CONFIG_FILE_NAME}`)) {
      console.error(`Error: ${CONFIG_FILE_NAME} already exists in this directory`);
      process.exit(1);
    }
  } else {
    if (await exists(project_name)) {
      console.error(`Project ${project_name} already exists`);
      process.exit(1);
    }
    await mkdir(project_name);
  }

  const agents_md = await readFile(`${import.meta.dir}/AGENTS.sample.md`);
  await writeFile(`${targetDir}/AGENTS.md`, agents_md);

  const config: WioConfig = { name: displayName };
  await writeFile(
    `${targetDir}/${CONFIG_FILE_NAME}`,
    YAML.stringify(config, null, 2),
  );

  console.log(`Project ${displayName} initialized successfully!`);
}

async function runRemove(args: string[]): Promise<void> {
  const cwd = process.cwd();
  const configPath = `${cwd}/${CONFIG_FILE_NAME}`;
  const agentsPath = `${cwd}/AGENTS.md`;

  const hasConfig = await exists(configPath);
  const hasAgents = await exists(agentsPath);

  if (!hasConfig) {
    console.error(`Error: No ${CONFIG_FILE_NAME} found in current directory.`);
    process.exit(1);
  }

  const force = args.includes("--force") || args.includes("-f");
  if (!force && process.stdin.isTTY) {
    const confirm = await prompt(
      `Remove ${CONFIG_FILE_NAME} and AGENTS.md from this directory? [y/N] `,
    );
    if (!/^[yY]/.test(confirm)) {
      console.log("Cancelled.");
      process.exit(0);
    }
  }

  await unlink(configPath);
  if (hasAgents) {
    await unlink(agentsPath);
  }

  console.log(
    `Removed: ${hasAgents ? `${CONFIG_FILE_NAME}, AGENTS.md` : CONFIG_FILE_NAME}`,
  );
}

async function runStatus(): Promise<void> {
  const cwd = process.cwd();
  const hasConfig = await exists(`${cwd}/${CONFIG_FILE_NAME}`);
  const hasIndexHtml = await exists(`${cwd}/index.html`);
  const hasAgentsMd = await exists(`${cwd}/AGENTS.md`);

  console.log(`Project status — ${cwd}`);
  console.log(`  ${hasConfig ? "✓" : "✗"} ${CONFIG_FILE_NAME}`);
  console.log(`  ${hasIndexHtml ? "✓" : "✗"} index.html`);
  console.log(`  ${hasAgentsMd ? "✓" : "✗"} AGENTS.md`);

  if (hasConfig) {
    const config = await readWioConfig();
    console.log(`  Project name: ${config.name ?? "(not set)"}`);
  }
}

async function runVersion(): Promise<void> {
  let version = "0.0.0";
  try {
    const pkg = JSON.parse(
      (await readFile(`${import.meta.dir}/../package.json`)).toString(),
    ) as { version?: string };
    version = pkg.version ?? "0.0.0";
  } catch {
    // ignore
  }
  console.log(`wio ${version}`);
}

const rawArgs = Bun.argv.slice(2);
const command = rawArgs[0];
const commandArgs = rawArgs.slice(1);

if (
  rawArgs.length === 0 ||
  command === "help" ||
  command === "--help" ||
  command === "-h"
) {
  showHelp();
  process.exit(0);
}

if (command === "--version" || command === "-V") {
  await runVersion();
  process.exit(0);
}

if (command === "login") {
  if (wantsHelp(commandArgs)) {
    showHelp();
    process.exit(0);
  }
  await runLogin(commandArgs);
  process.exit(0);
}

if (command === "push") {
  if (wantsHelp(commandArgs)) {
    showHelp();
    process.exit(0);
  }
  await runPush();
  process.exit(0);
}

if (command === "init") {
  if (wantsHelp(commandArgs)) {
    showHelp();
    process.exit(0);
  }
  await runInit(commandArgs);
  process.exit(0);
}

if (command === "remove" || command === "rm") {
  if (wantsHelp(commandArgs)) {
    showHelp();
    process.exit(0);
  }
  await runRemove(commandArgs);
  process.exit(0);
}

if (command === "status") {
  if (wantsHelp(commandArgs)) {
    showHelp();
    process.exit(0);
  }
  await runStatus();
  process.exit(0);
}

console.error(`Unknown command: ${command}`);
console.error("Run 'wio help' for usage.");
process.exit(1);
