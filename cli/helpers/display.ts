import { readWioConfig } from "./config";
import { getVersion } from "./utils";
import { c } from "./pretty_print";

// eslint-disable-next-line no-control-regex
export const stripAnsi = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");

export function padRight(s: string, w: number): string {
  const len = stripAnsi(s).length;
  return s + " ".repeat(Math.max(0, w - len));
}

function centerInWidth(s: string, w: number): string {
  const len = stripAnsi(s).length;
  const pad = Math.max(0, Math.floor((w - len) / 2));
  return " ".repeat(pad) + s + " ".repeat(Math.max(0, w - len - pad));
}

const logoRows = [
  `  ${c.blue(`██╗    ██╗██╗ ██████╗`)}  `,
  `  ${c.blue(`██║    ██║██║██╔═══██╗`)} `,
  `  ${c.blue(`██║ █╗ ██║██║██║   ██║`)} `,
  `  ${c.blue(`██║███╗██║██║██║   ██║`)} `,
  `  ${c.blue(`╚███╔███╔╝██║╚██████╔╝`)} `,
  `  ${c.blue(` ╚══╝╚══╝ ╚═╝ ╚═════╝`)}  `,
];

const LEFT_WIDTH_MIN = 34;
const RIGHT_WIDTH_MIN = 40;
const MAX_BOX_WIDTH = 80;
const DIV = c.blue(` │ `);
const NARROW_THRESHOLD = LEFT_WIDTH_MIN + 3 + RIGHT_WIDTH_MIN + 2; // 79

export async function printLogo() {
  const version = await getVersion();
  const w = process.stdout.columns ?? 80;
  const logoWidth = stripAnsi(logoRows[0] ?? "").length;
  const versionText = ` wio v${version} `;

  const config = await readWioConfig();
  const isSignedIn = Boolean(config.auth?.token);
  const helpLines = [
    ...(isSignedIn
      ? [`Logged in as user: ${config.auth?.tag ?? "?"}`, ""]
      : [
          c.blue("Sign in"),
          "Visit https://wio.onl/register",
          "> login <user-tag>",
          "",
        ]),
    c.blue("Tips for getting started"),
    "> init to create a new project",
    "> help for full command list",
    "",
    "Visit https://wio.onl for more info.",
  ];

  console.log();

  if (w < NARROW_THRESHOLD) {
    // Single column layout
    const innerWidth = Math.max(
      logoWidth + 2,
      Math.min(MAX_BOX_WIDTH - 2, w - 2),
    );
    const topRemaining = Math.max(0, innerWidth - versionText.length);
    const top =
      c.blue(`┌${"─".repeat(topRemaining)}`) + c.dim(versionText) + c.blue(`┐`);
    const mid = c.blue(`├${"─".repeat(innerWidth)}┤`);
    const bottom = c.blue(`└${"─".repeat(innerWidth)}┘`);
    const row = (line: string) =>
      `${c.blue("│")}${padRight(line, innerWidth)}${c.blue("│")}`;

    console.log(top);
    console.log(row(""));
    for (const logoRow of logoRows) {
      console.log(row(centerInWidth(logoRow, innerWidth)));
    }
    console.log(row(""));
    console.log(mid);
    console.log(row(""));
    for (const line of helpLines) {
      console.log(row(` ${line}`));
    }
    console.log(row(""));
    console.log(bottom);
  } else {
    // Two column layout
    const leftWidth = Math.max(LEFT_WIDTH_MIN, logoWidth + 2);
    const boxWidth = Math.max(NARROW_THRESHOLD, Math.min(MAX_BOX_WIDTH, w));
    const totalInner = boxWidth - 2;
    const rightWidth = totalInner - leftWidth - 3;
    const leftLines: string[] = [
      "",
      ...logoRows.map((row) => centerInWidth(row, leftWidth)),
      "",
    ];

    const maxLines = Math.max(leftLines.length, helpLines.length);
    const topRemaining = Math.max(0, totalInner - versionText.length);
    const top =
      c.blue(`┌${"─".repeat(topRemaining)}`) + c.dim(versionText) + c.blue(`┐`);
    const bottom = c.blue(`└${"─".repeat(totalInner)}┘`);

    console.log(top);
    for (let i = 0; i < maxLines; i++) {
      const left = padRight(leftLines[i] ?? "", leftWidth);
      const rightRaw = helpLines[i] ?? "";
      console.log(
        `${c.blue(`│`)}${left}${DIV}${padRight(rightRaw, rightWidth)}${c.blue(`│`)}`,
      );
    }
    console.log(bottom);
  }
}
