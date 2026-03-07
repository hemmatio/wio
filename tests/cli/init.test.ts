import { describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { fileURLToPath } from "url";
import { YAML } from "bun";

describe("cli init", () => {
  test("preserves existing auth when initializing a project", async () => {
    const workspaceDir = await mkdtemp(join(tmpdir(), "wio-cli-init-"));

    try {
      await writeFile(
        join(workspaceDir, "wio.yaml"),
        YAML.stringify({ auth: { token: "test-token", tag: "test-user" } }),
      );

      const cliEntry = fileURLToPath(
        new URL("../../cli/index.ts", import.meta.url),
      );
      const result = Bun.spawnSync({
        cmd: [process.execPath, cliEntry, "init", "demo"],
        cwd: workspaceDir,
        stderr: "pipe",
        stdout: "pipe",
      });

      expect(result.exitCode).toBe(0);

      const outputPath = join(workspaceDir, "demo", "wio.yaml");
      const outputRaw = await readFile(outputPath, "utf8");
      const output = YAML.parse(outputRaw) as {
        name?: string;
        auth?: { token?: string; tag?: string };
      };

      expect(output.name).toBe("demo");
      expect(output.auth?.token).toBe("test-token");
      expect(output.auth?.tag).toBe("test-user");
    } finally {
      await rm(workspaceDir, { recursive: true, force: true });
    }
  });
});
