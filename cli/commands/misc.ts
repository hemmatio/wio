import { printError, printInfo, c } from "../helpers/pretty_print";
import { describeError } from "../helpers/errors";
import { getVersion } from "../helpers/utils";
import { stripAnsi, padRight } from "../helpers/display";

export const COMMANDS = [
  ["init [name]", "Create new project"],
  ["push", "Push to remote"],
  ["login <user-tag>", "Sign in"],
  ["logout", "Sign out"],
  ["status", "Show project + auth status"],
  ["--interactive", "Run wio --interactive to start interactive shell"],
  ["version", "Show version"],
  ["ideas", "Sample project ideas"],
  ["help", "Show help"],
  ["exit, quit, q", "Exit"],
];

const COMMAND_USAGE: Record<string, string[]> = {
  init: [
    "Usage: wio init [name]",
    "",
    "  Creates a new Wio project in a new directory.",
    "  Use '.' to initialize in the current directory.",
  ],
  push: [
    "Usage: wio push",
    "",
    "  Packages and uploads the current project to Wio.",
    "  Requires login. Run: wio login <user-tag>",
  ],
  login: [
    "Usage: wio login <user-tag>",
    "",
    "  Signs in with your Wio user tag.",
    "  Get a tag at https://wio.onl/register",
  ],
  logout: ["Usage: wio logout", "", "  Removes your saved auth token."],
  status: [
    "Usage: wio status",
    "",
    "  Shows project files and login state for the current directory.",
  ],
  ideas: [
    "Usage: wio ideas",
    "",
    "  Prints sample project ideas to inspire you.",
  ],
  "--interactive": [
    "Usage: wio --interactive",
    "",
    "  Run this from your terminal to start an interactive shell where",
    "  you can run wio commands and shell commands. Requires a TTY.",
  ],
  version: ["Usage: wio version", "", "  Prints the installed wio version."],
};

export async function showHelp() {
  const commands = process.env.WIO_MINIMAL_COLOR
    ? COMMANDS.filter(([cmd]) => !cmd?.startsWith("exit"))
    : COMMANDS;
  const cmdWidth = Math.max(
    ...commands.map(([cmd]) => stripAnsi(cmd ?? "").length),
  );
  printInfo("Commands:");
  for (const [cmd, desc] of commands) {
    const padded = padRight(c.blue(cmd ?? ""), cmdWidth);
    printInfo(`  ${padded}  ${desc ?? ""}`);
  }
  console.log();
  printInfo("Visit https://wio.onl for more information.");
}

export async function showCommandHelp(cmd: string): Promise<void> {
  const lines = COMMAND_USAGE[cmd];
  if (!lines) {
    await showHelp();
    return;
  }
  for (const line of lines) {
    printInfo(line);
  }
  console.log();
}

const SAMPLE_IDEAS = [
  "An app that connects student developers with clients projects",
  "A game that allows users to create and share their own levels with friends",
  "A way for elementary school teachers to create and share math worksheets",
  "A portfolio website with blogs and comments",
  "A birthday invitation webapp to share with friends",
  "A custom avatar creator for social media",
];

export async function runSampleIdeas(): Promise<void> {
  printInfo("Sample project ideas to build with Wio:\n");
  for (let i = 0; i < SAMPLE_IDEAS.length; i++) {
    printInfo(`  ${i + 1}. ${SAMPLE_IDEAS[i]}`);
  }
}

export async function runVersion(): Promise<void> {
  const version = await getVersion();
  printInfo(`wio v${version}`);
}

// Returns false if the command was not found (exit 127), true otherwise.
export async function runShellCommand(line: string): Promise<boolean> {
  const trimmed = line.trim();
  if (!trimmed) return true;

  const parts = trimmed.split(/\s+/);
  const cmd = parts[0] ?? "";

  if (cmd === "cd") {
    let path = trimmed.slice(2).trim() || (process.env.HOME ?? "~");
    if (
      (path.startsWith('"') && path.endsWith('"')) ||
      (path.startsWith("'") && path.endsWith("'"))
    ) {
      path = path.slice(1, -1);
    }
    try {
      process.chdir(path);
    } catch (err) {
      printError(`cd: ${describeError(err)}`);
    }
    return true;
  }

  const shell = process.env.SHELL ?? "/bin/sh";
  try {
    const proc = Bun.spawn([shell, "-c", trimmed], {
      stdio: ["inherit", "inherit", "pipe"],
      cwd: process.cwd(),
      env: { ...process.env, WIO_REPL: "1" },
    });
    const [exitCode, stderr] = await Promise.all([
      proc.exited,
      new Response(proc.stderr).text(),
    ]);
    if (exitCode === 127) {
      return false;
    }
    if (stderr) process.stderr.write(stderr);
    if (exitCode !== 0) {
      process.exitCode = exitCode;
    }
    return true;
  } catch (err) {
    printError(describeError(err));
    return true;
  }
}
