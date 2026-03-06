import { readFile } from "fs/promises";

export async function getVersion(): Promise<string> {
  try {
    const pkg = JSON.parse(
      (await readFile(`${import.meta.dir}/../package.json`)).toString(),
    ) as { version?: string };
    return pkg.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}

export function getBaseName(path: string): string {
  const normalized = path.replace(/[\\/]+$/, "");
  const parts = normalized.split(/[\\/]/);
  return parts[parts.length - 1] ?? "";
}

export function getShortCwd(): string {
  const cwd = process.cwd();
  const home = process.env.HOME ?? "~";
  if (home && cwd.startsWith(home)) {
    return `~${cwd.slice(home.length)}`;
  }
  const base = getBaseName(cwd);
  return base ? `~/${base}` : "~";
}

export function exitOrReturn(code: number, interactive: boolean): never | void {
  if (interactive) return;
  process.exit(code);
}

export function validateProjectName(name: string): string | null {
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

export function wantsHelp(args: string[]): boolean {
  return args.includes("--help") || args.includes("-h");
}
