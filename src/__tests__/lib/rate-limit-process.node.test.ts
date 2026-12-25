import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";

const LIMIT_MS = 30_000;

describe("rate-limit in a process of its own", () => {
  it(
    "lets a process that made one check in production without a store end by itself",
    () => {
      const { outputText } = transpileModule(readFileSync("src/lib/rate-limit.ts", "utf8"), {
        compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
      });
      const script = `const limiter = {};
(function (exports) {
${outputText}
})(limiter);
limiter
  .rateLimit("otp-send", "visitor@example.invalid")
  .then((allowed) => console.log("checked: " + allowed));`;
      const result = spawnSync(process.execPath, ["-e", script], {
        env: { NODE_ENV: "production", PATH: process.env.PATH },
        encoding: "utf8",
        timeout: LIMIT_MS,
        killSignal: "SIGKILL",
      });
      expect(result.error).toBeUndefined();
      expect(result).toMatchObject({ status: 0, signal: null });
      expect(result.stdout).toContain("checked: true");
    },
    2 * LIMIT_MS,
  );
});
