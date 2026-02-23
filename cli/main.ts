#!/usr/bin/env bun
/**
 * Wio CLI — create, manage, and deploy Wio projects.
 * Commands: init, push, remove, status, help.
 *
 * Note: may have to refactor this file in the future.
 */

import { createInterface } from "node:readline";
import { exists, mkdir, readFile, unlink, writeFile } from "fs/promises";
import { basename } from "node:path";
import { YAML } from "bun";

// --- Terminal output ---
const forceColor = !!process.env.FORCE_COLOR;
const noColor =
  !!process.env.NO_COLOR || (!process.stdout.isTTY && !forceColor);
const blueRgb = (r: number, g: number, b: number) => (s: string) =>
  noColor ? s : `\x1b[38;2;${r};${g};${b}m${s}\x1b[0m`;
const c = {
  green: (s: string) => (noColor ? s : `\x1b[32m${s}\x1b[0m`),
  red: (s: string) => (noColor ? s : `\x1b[31m${s}\x1b[0m`),
  dim: (s: string) => (noColor ? s : `\x1b[2m${s}\x1b[0m`),
  yellow: (s: string) => (noColor ? s : `\x1b[33m${s}\x1b[0m`),
  blue: blueRgb(107, 139, 181), // #6b8bb5 - lighter for contrast
  blueLight: blueRgb(143, 168, 201), // #8fa8c9 - lighter still
};

// --- Version check ---
const MIN_BUN_VERSION = "1.0.0";

/** Parse semver string into [major, minor, patch] numbers. */
function parseVersion(v: string): number[] {
  return v
    .split(".")
    .slice(0, 3)
    .map((n) => parseInt(n, 10) || 0);
}

/** Returns true if version a >= version b. */
function versionGte(a: string, b: string): boolean {
  const va = parseVersion(a);
  const vb = parseVersion(b);
  for (let i = 0; i < 3; i++) {
    const ai = va[i] ?? 0;
    const bi = vb[i] ?? 0;
    if (ai > bi) return true;
    if (ai < bi) return false;
  }
  return true;
}

/** Warn if Bun is below MIN_BUN_VERSION; returns false if outdated. */
async function checkBunVersion(): Promise<boolean> {
  const current = ((Bun.version ?? "0.0.0") as string).split("-")[0] ?? "0.0.0";
  if (!versionGte(current, MIN_BUN_VERSION)) {
    console.error(
      c.red(
        `Warning: Bun ${current} may be too old. Wio recommends Bun >= ${MIN_BUN_VERSION}.`,
      ),
    );
    console.error(c.dim("  Install the latest: https://bun.sh\n"));
    return false;
  }
  return true;
}

/** Print usage and available commands to stdout. */
function showHelp() {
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
  console.log(`${logo}

Usage: wio <command> [options]

Commands:
  init [project_name]  Create a new Wio project
    $ wio init my-app     # new project
    $ wio init .          # in current directory

  push                 Deploy project to remote (run from project directory)
    $ wio push

  remove, rm [-f]      Remove Wio project files from current directory
    $ wio remove           # prompts for confirmation
    $ wio remove -f        # skip confirmation

  status               Show project status (run from project directory)
    $ wio status

  help                 Show this help message
    $ wio help

Sample workflow (Using Claude Code CLI to create a course ranker project):
  $ wio init course-ranker
  $ cd course-ranker
  $ claude "Create a Course Ranker frontend (index.html, css/style.css, js/app.js) and edit wio.yaml, AGENTS.md for a courses API"
  $ wio status
  $ wio push

Documentation: https://github.com/csc301-2026-s/project-make-no-mistake`);
}

/** Returns error message if invalid, or null if valid. "." is a special case for current dir. */
function validateProjectName(name: string): string | null {
  if (name === ".") return null; // special case, handled separately
  const trimmed = name.trim();
  if (!trimmed) return "Project name cannot be empty.";
  if (trimmed !== name)
    return "Project name cannot have leading or trailing spaces.";
  // Allow: letters, numbers, hyphens, underscores
  if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    return "Project name can only contain letters, numbers, hyphens, and underscores.";
  }
  if (/^-/.test(trimmed)) return "Project name cannot start with a hyphen.";
  if (trimmed.length > 50)
    return "Project name must be 50 characters or fewer.";
  return null;
}

/** Read a single line from stdin; trims whitespace. */
function prompt(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

/** True if --help or -h is in args. */
function wantsHelp(args: string[]): boolean {
  return args.includes("--help") || args.includes("-h");
}

// --- Command handlers ---

/** Remove wio.yaml and optionally AGENTS.md from cwd. Uses -f/--force to skip confirmation. */
async function runRemove(args: string[]): Promise<void> {
  await checkBunVersion();
  const cwd = process.cwd();
  const hasWioYaml = await exists(`${cwd}/wio.yaml`);
  const hasAgentsMd = await exists(`${cwd}/AGENTS.md`);

  if (!hasWioYaml) {
    console.error(c.red("Error: No wio.yaml found in current directory."));
    console.error(
      c.dim("\nRun this command from your Wio project directory.\n"),
    );
    process.exit(1);
  }

  const force = args.includes("--force") || args.includes("-f");
  if (!force && process.stdin.isTTY) {
    const confirm = await prompt(
      "Remove wio.yaml and AGENTS.md from this directory? [y/N] ",
    );
    if (!/^[yY]/.test(confirm)) {
      console.log(c.dim("Cancelled."));
      process.exit(0);
    }
  }

  const removed: string[] = ["wio.yaml"];
  await unlink(`${cwd}/wio.yaml`);
  if (hasAgentsMd) {
    await unlink(`${cwd}/AGENTS.md`);
    removed.push("AGENTS.md");
  }

  console.log(`\n${c.green("✓")} Removed: ${removed.join(", ")}\n`);
}

/** Show project status: presence of wio.yaml, index.html, AGENTS.md, and parsed project name. */
async function runStatus(): Promise<void> {
  await checkBunVersion();
  const cwd = process.cwd();
  const hasWioYaml = await exists(`${cwd}/wio.yaml`);
  const hasIndexHtml = await exists(`${cwd}/index.html`);
  const hasAgentsMd = await exists(`${cwd}/AGENTS.md`);

  console.log(`\n${c.dim("Project status")} — ${cwd}\n`);
  console.log(`  ${hasWioYaml ? c.green("✓") : c.red("✗")} wio.yaml`);
  console.log(`  ${hasIndexHtml ? c.green("✓") : c.red("✗")} index.html`);
  console.log(`  ${hasAgentsMd ? c.green("✓") : c.red("✗")} AGENTS.md`);

  if (hasWioYaml) {
    try {
      const config = YAML.parse(
        (await readFile(`${cwd}/wio.yaml`)).toString(),
      ) as { name?: string };
      console.log(
        `\n  ${c.dim("Project name:")} ${config.name ?? "(not set)"}`,
      );
    } catch {
      console.log(`\n  ${c.yellow("wio.yaml present but could not parse")}`);
    }
  } else {
    console.log(
      `\n${c.dim("  Not a Wio project. Run 'wio init' to create one.")}\n`,
    );
  }
}

/** Deploy project to remote. Requires wio.yaml with a 'name' field (deployment not yet implemented). */
async function runPush(): Promise<void> {
  await checkBunVersion();
  const cwd = process.cwd();

  if (!(await exists(`${cwd}/wio.yaml`))) {
    console.error(c.red("Error: No wio.yaml found in current directory."));
    console.error(
      c.dim(
        "\nRun this command from your project directory, or create a project first with:\n  wio init <project_name>\n",
      ),
    );
    process.exit(1);
  }

  const config = YAML.parse((await readFile(`${cwd}/wio.yaml`)).toString()) as {
    name?: string;
  };

  if (!config.name) {
    console.error(
      c.red("Error: No name found in wio.yaml. Add a 'name' field."),
    );
    process.exit(1);
  }

  console.log(`Pushing ${config.name} to remote...`);
  console.log(c.dim("(Deployment coming soon)"));
}

/** Create a new Wio project: wio.yaml and AGENTS.md. Use "." to init in current directory. */
async function runInit(args: string[]): Promise<void> {
  const firstPositional = args.find((a) => !a.startsWith("-"));
  let projectName = firstPositional?.trim() ?? "";

  if (!projectName) {
    if (process.stdin.isTTY) {
      projectName = await prompt("Project name: ");
      if (!projectName) {
        console.error(c.red("Error: Project name is required."));
        process.exit(1);
      }
    } else {
      console.error(
        c.red("Error: Project name is required (non-interactive mode).\n"),
      );
      console.error(
        c.dim("Usage: wio init <project_name>\nExample: wio init my-app\n"),
      );
      process.exit(1);
    }
  }

  const validationError = validateProjectName(projectName);
  if (validationError) {
    console.error(c.red(`Error: ${validationError}`));
    console.error(
      c.dim("  Use only letters, numbers, hyphens, and underscores.\n"),
    );
    process.exit(1);
  }

  await checkBunVersion();

  const useCurrentDir = projectName === ".";
  const cwd = process.cwd();
  const targetDir = useCurrentDir ? cwd : projectName;
  const displayName = useCurrentDir ? basename(cwd) || "project" : projectName;

  if (useCurrentDir) {
    if (await exists(`${cwd}/wio.yaml`)) {
      console.error(
        c.red("Error: This directory already has a wio.yaml file."),
      );
      console.error(
        c.dim("  Remove it first or choose a different directory.\n"),
      );
      process.exit(1);
    }
  } else {
    if (await exists(projectName)) {
      console.error(c.red(`Error: Directory "${projectName}" already exists.`));
      console.error(
        c.dim("  Choose a different name or remove the existing directory.\n"),
      );
      process.exit(1);
    }
    await mkdir(projectName);
  }

  await writeFile(`${targetDir}/wio.yaml`, `name: ${displayName}\n`);

  const agentsMd = await readFile(`${import.meta.dir}/AGENTS.sample.md`);
  await writeFile(`${targetDir}/AGENTS.md`, agentsMd);

  const pathPrefix = useCurrentDir ? "" : `${projectName}/`;
  console.log(
    `\n${c.green("✓")} Project "${displayName}" created successfully!\n`,
  );
  console.log(c.dim("  Created files:"));
  console.log(`  ├── ${pathPrefix}wio.yaml   (project config)`);
  console.log(`  └── ${pathPrefix}AGENTS.md  (AI agent instructions)\n`);
  console.log(c.dim("  Next steps:"));
  if (!useCurrentDir) {
    console.log(`  1. cd ${projectName}`);
    console.log(`  2. Add your frontend (index.html, etc.)`);
    console.log(`  3. wio push    (when ready to deploy)\n`);
  } else {
    console.log(`  1. Add your frontend (index.html, etc.)`);
    console.log(`  2. wio push    (when ready to deploy)\n`);
  }
}

// --- Entry point: parse args and dispatch commands ---
const rawArgs = Bun.argv.slice(2);
const command = rawArgs[0];
const commandArgs = rawArgs.slice(1);

// No args or global help
if (
  rawArgs.length === 0 ||
  command === "help" ||
  command === "--help" ||
  command === "-h"
) {
  showHelp();
  process.exit(0);
}

// Version flag
if (command === "--version" || command === "-V") {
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
  process.exit(0);
}

// Subcommands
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

// Unknown command
console.error(c.red(`Unknown command: ${command}`));
console.error(c.dim("Run 'wio help' for usage."));
process.exit(1);
