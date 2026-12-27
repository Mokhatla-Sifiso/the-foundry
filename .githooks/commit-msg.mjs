import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { TITLE_ADVICE, TITLE_PATTERN } from "../.github/scripts/title-rule.mjs";

const merging = spawnSync("git", ["rev-parse", "--quiet", "--verify", "MERGE_HEAD"]).status === 0;
const edited = process.env.GIT_EDITOR !== ":";
const subject = readFileSync(process.argv[2], "utf8")
  .split("\n")
  .find((line) => line.trim() !== "" && !(edited && line.startsWith("#")));

if (!merging && !TITLE_PATTERN.test(subject ?? "")) {
  console.error(TITLE_ADVICE);
  process.exitCode = 1;
}
