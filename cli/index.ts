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
import { Colours, pp } from "./helpers/pretty_print";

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

const printError = (text: string) => pp({ text, colour: Colours.Red });
const printSuccess = (text: string) => pp({ text, colour: Colours.Green });
const printInfo = (text: string) => pp({ text, colour: Colours.Gray });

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
  printInfo(`Usage: wio <command> [options]

Commands:
  init [project_name]  Create a new Wio project
  push                 Deploy project to remote
  login <user-tag>     Authenticate and store token in wio.yaml
  remove, rm [-f]      Remove wio.yaml and AGENTS.md from current directory
  status               Show project status
  sample-ideas         Show sample project ideas to get started
  help                 Show this help message

Visit https://wio.onl for more information.
`);
}

async function runLogin(args: string[]): Promise<void> {
  const tag = args[0]?.trim();
  if (!tag) {
    printError("Error: user tag is required");
    printError("Usage: wio login <user-tag>");
    process.exit(1);
  }

  const response = await fetch(`${API_URL}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tag }),
  });

  if (!response.ok) {
    printError("Unauthorized: user tag not recognized");
    process.exit(1);
  }

  const body = (await response.json()) as { token?: string };
  const config = await readWioConfig();
  config.auth = {
    ...(config.auth ?? {}),
    token: body.token,
  };
  await writeWioConfig(config);
  printSuccess(`Login successful. Token saved to ${CONFIG_FILE_NAME}.`);
}

async function runPush(): Promise<void> {
  const cwd = process.cwd();
  const config = await readWioConfig();
  if (!config.name) {
    printError(`No name found in ${CONFIG_FILE_NAME}`);
    process.exit(1);
  }

  const project_name = config.name;

  printInfo(`Pushing ${project_name} to remote...`);
  printInfo(`Scanning project files...`);

  // Scan for all files in the project directory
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
    process.exit(1);
  }

  printInfo(`Sending to server...`);

  const formData = new FormData();
  formData.append("name", project_name);
  formData.append("archive", blob, `${project_name}.tar.gz`);

  try {
    const response = await fetchWithAuth(`${API_URL}/api/site`, {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      printError(`Server error: ${response.status} ${response.statusText}`);
      process.exit(1);
    }

    const result = await response.json();
    printSuccess(`Push successful! ${JSON.stringify(result)}`);
  } catch (err) {
    printError(`Failed to connect to server: ${(err as Error).message}`);
    process.exit(1);
  }
}

async function runInit(args: string[]): Promise<void> {
  let project_name = args.find((a) => !a.startsWith("-"))?.trim() ?? "";

  if (!project_name) {
    if (process.stdin.isTTY) {
      project_name = await prompt("Project name: ");
      if (!project_name) {
        printError("Error: project name is required");
        process.exit(1);
      }
    } else {
      printError("Error: project name is required (non-interactive mode)");
      printError("Usage: wio init <project_name>");
      process.exit(1);
    }
  }

  const validationError = validateProjectName(project_name);
  if (validationError) {
    printError(`Error: ${validationError}`);
    process.exit(1);
  }

  const cwd = process.cwd();
  const useCurrentDir = project_name === ".";
  const targetDir = useCurrentDir ? cwd : project_name;
  const displayName = useCurrentDir
    ? getBaseName(cwd) || "project"
    : project_name;

  if (useCurrentDir) {
    if (await exists(`${cwd}/${CONFIG_FILE_NAME}`)) {
      printError(`Error: ${CONFIG_FILE_NAME} already exists in this directory`);
      process.exit(1);
    }
  } else {
    if (await exists(project_name)) {
      printError(`Project ${project_name} already exists`);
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

  printSuccess(`Project ${displayName} initialized successfully!`);
}

async function runRemove(args: string[]): Promise<void> {
  const cwd = process.cwd();
  const configPath = `${cwd}/${CONFIG_FILE_NAME}`;
  const agentsPath = `${cwd}/AGENTS.md`;

  const hasConfig = await exists(configPath);
  const hasAgents = await exists(agentsPath);

  if (!hasConfig) {
    printError(`Error: No ${CONFIG_FILE_NAME} found in current directory.`);
    process.exit(1);
  }

  const force = args.includes("--force") || args.includes("-f");
  if (!force && process.stdin.isTTY) {
    const confirm = await prompt(
      `Remove ${CONFIG_FILE_NAME} and AGENTS.md from this directory? [y/N] `,
    );
    if (!/^[yY]/.test(confirm)) {
      printInfo("Cancelled.");
      process.exit(0);
    }
  }

  await unlink(configPath);
  if (hasAgents) {
    await unlink(agentsPath);
  }

  printSuccess(
    `Removed: ${hasAgents ? `${CONFIG_FILE_NAME}, AGENTS.md` : CONFIG_FILE_NAME}`,
  );
}

async function runStatus(): Promise<void> {
  const cwd = process.cwd();
  const hasConfig = await exists(`${cwd}/${CONFIG_FILE_NAME}`);
  const hasIndexHtml = await exists(`${cwd}/index.html`);
  const hasAgentsMd = await exists(`${cwd}/AGENTS.md`);

  printInfo(`Project status — ${cwd}`);
  printInfo(`  ${hasConfig ? "✓" : "✗"} ${CONFIG_FILE_NAME}`);
  printInfo(`  ${hasIndexHtml ? "✓" : "✗"} index.html`);
  printInfo(`  ${hasAgentsMd ? "✓" : "✗"} AGENTS.md`);

  if (hasConfig) {
    const config = await readWioConfig();
    printInfo(`  Project name: ${config.name ?? "(not set)"}`);
  }
}

const SAMPLE_IDEAS = [
  "An app that connects student developers with clients projects",
  "A game that allows users to create and share their own levels with friends",
  "A way for elementary school teachers to create and share math worksheets",
  "A portfolio website with blogs and comments",
  "A birthday invitation webapp to share with friends",
  "A custom avatar creator for social media",
];

async function runSampleIdeas(): Promise<void> {
  printInfo("Sample project ideas to build with Wio:\n");
  for (let i = 0; i < SAMPLE_IDEAS.length; i++) {
    printInfo(`  ${i + 1}. ${SAMPLE_IDEAS[i]}`);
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
  printInfo(`wio ${version}`);
}

const rawArgs = Bun.argv.slice(2);
const command = rawArgs[0];
const commandArgs = rawArgs.slice(1);

printLogo();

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

if (command === "sample-ideas") {
  if (wantsHelp(commandArgs)) {
    showHelp();
    process.exit(0);
  }
  await runSampleIdeas();
  process.exit(0);
}

printError(`Unknown command: ${command}`);
printError("Run 'wio help' for usage.");
process.exit(1);
