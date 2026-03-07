#!/usr/bin/env bun
import { printError, c } from "./helpers/pretty_print";
import { formatError } from "./helpers/errors.ts";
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
    await runLogout(interactive);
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

async function main(): Promise<void> {
  const rawArgs = Bun.argv.slice(2);
  const command = rawArgs[0];
  const commandArgs = rawArgs.slice(1);

  const willEnterReplLoop =
    rawArgs.length >= 1 &&
    command === "--interactive" &&
    !wantsHelp(commandArgs) &&
    process.stdin.isTTY;
  if (!willEnterReplLoop) {
    process.env.WIO_MINIMAL_COLOR = "1";
  }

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

  if (rawArgs.length === 0) {
    await showHelp();
    process.exit(0);
  }

  if (command === "--interactive") {
    if (wantsHelp(commandArgs)) {
      await showCommandHelp("--interactive");
      process.exit(0);
    }
    if (!process.stdin.isTTY) {
      printError(
        "Interactive mode (--interactive) requires an interactive terminal.",
      );
      process.exit(1);
    }
    await printLogo();
    while (true) {
      let userInput: string;
      try {
        userInput = await styledInput("", {
          prefix: `wio ${c.dim(getShortCwd())} > `,
        });
      } catch (err) {
        const msg = formatError(err);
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

  console.log();
  const handled = await runCommand(command!, commandArgs, false);
  console.log();
  if (handled) process.exit(0);

  printError(`Unknown command: ${command}`);
  printError("Run 'wio help' for usage.");
  process.exit(1);
}

main().catch((err) => {
  printError(formatError(err));
  process.exit(1);
});
