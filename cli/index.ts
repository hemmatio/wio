#!/usr/bin/env bun
import { printError, c } from "./helpers/pretty_print";
import { printLogo } from "./helpers/display";
import { getShortCwd, wantsHelp } from "./helpers/utils";
import { styledInput } from "./helpers/input";
import { runLogin, runLogout } from "./commands/auth";
import { runInit, runPush, runStatus } from "./commands/project";
import {
  showHelp,
  showCommandHelp,
  runSampleIdeas,
  runVersion,
  runShellCommand,
} from "./commands/misc";

async function runCommand(
  cmd: string,
  args: string[],
  interactive: boolean,
): Promise<boolean> {
  if (cmd === "exit" || cmd === "quit" || cmd === "q") {
    return true;
  }
  if (cmd === "help" || cmd === "--help" || cmd === "-h") {
    await showHelp();
    return true;
  }
  if (cmd === "version" || cmd === "--version" || cmd === "-V") {
    await runVersion();
    return true;
  }
  if (cmd === "login") {
    if (wantsHelp(args)) {
      await showCommandHelp("login");
      return true;
    }
    await runLogin(args, interactive);
    return true;
  }
  if (cmd === "logout") {
    await runLogout();
    return true;
  }
  if (cmd === "push") {
    if (wantsHelp(args)) {
      await showCommandHelp("push");
      return true;
    }
    await runPush(interactive);
    return true;
  }
  if (cmd === "init") {
    if (wantsHelp(args)) {
      await showCommandHelp("init");
      return true;
    }
    await runInit(args, interactive);
    return true;
  }
  if (cmd === "status") {
    if (wantsHelp(args)) {
      await showCommandHelp("status");
      return true;
    }
    await runStatus();
    return true;
  }
  if (cmd === "ideas") {
    if (wantsHelp(args)) {
      await showCommandHelp("ideas");
      return true;
    }
    await runSampleIdeas();
    return true;
  }
  return false;
}

const rawArgs = Bun.argv.slice(2);
const command = rawArgs[0];
const commandArgs = rawArgs.slice(1);

const REPL_LAUNCH_COMMANDS = new Set([
  "help",
  "--help",
  "-h",
  "init",
  "push",
  "login",
  "logout",
  "status",
  "ideas",
  "version",
  "--version",
  "-V",
]);
const isReplLaunchCommand =
  rawArgs.length >= 1 && command && REPL_LAUNCH_COMMANDS.has(command);
const isExitCommand =
  rawArgs.length === 1 &&
  (command === "exit" || command === "quit" || command === "q");

if (isExitCommand) {
  process.exit(0);
}

const isInsideWioRepl = process.env.WIO_REPL === "1";

if (isInsideWioRepl) {
  if (rawArgs.length === 0) process.exit(0);
  const handled = await runCommand(command!, commandArgs, false);
  if (handled) process.exit(0);
  printError(`Unknown command: ${command}`);
  process.exit(1);
}

if (rawArgs.length === 0 || (isReplLaunchCommand && process.stdin.isTTY)) {
  await printLogo();
  if (process.stdin.isTTY) {
    if (isReplLaunchCommand) {
      const typedLine = rawArgs.join(" ");
      console.log(`wio ${getShortCwd()} > ${typedLine}`);
      console.log();
      await runCommand(command!, commandArgs, true);
      console.log();
    }

    while (true) {
      let userInput: string;
      try {
        userInput = await styledInput("", {
          prefix: `wio ${c.dim(getShortCwd())} > `,
        });
      } catch (err) {
        const msg = (err as Error).message ?? "";
        if (
          msg.includes("SIGINT") ||
          msg.includes("ExitPromptError") ||
          msg.includes("force closed")
        ) {
          process.exit(0);
        }
        throw err;
      }
      if (!userInput) continue;
      const parts = userInput.trim().split(/\s+/);
      const cmd = parts[0] ?? "";
      const args = parts.slice(1);
      if (cmd === "exit" || cmd === "quit" || cmd === "q") {
        process.exit(0);
      }
      console.log();
      const handled = await runCommand(cmd, args, true);
      if (!handled) {
        const shellHandled = await runShellCommand(userInput);
        if (!shellHandled) {
          printError(`Unknown command: ${cmd}`);
          printError("Run 'wio help' for a list of wio commands.");
        }
      }
      console.log();
    }
  }
  process.exit(0);
}

console.log();
const handled = await runCommand(command!, commandArgs, false);
console.log();
if (handled) process.exit(0);

printError(`Unknown command: ${command}`);
printError("Run 'wio help' for usage.");
process.exit(1);
