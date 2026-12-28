import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { TITLE_ADVICE, TITLE_PATTERN } from "../.github/scripts/title-rule.mjs";

const CHECKS = ["typecheck", "test"];
const SETTINGS = /^\.env(\..+)?$/i;
const EXAMPLE = ".env.example";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

const pushedRefs = () =>
  readFileSync(0, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split(" "))
    .filter(([, commit]) => !/^0+$/.test(commit));

const badlyNamed = (commits) =>
  git("log", "--no-merges", "--format=%h %s", ...commits, "--not", "--remotes")
    .split("\n")
    .filter(Boolean)
    .filter((line) => !TITLE_PATTERN.test(line.slice(line.indexOf(" ") + 1)));

function refusal(refs) {
  const settings = readdirSync(".").filter((name) => SETTINGS.test(name) && name !== EXAMPLE);
  if (settings.length > 0) {
    return `This copy holds ${settings.join(", ")}. The tests do not run beside live settings.`;
  }
  const head = git("rev-parse", "HEAD");
  const other = refs.find(([, commit]) => git("rev-parse", `${commit}^{commit}`) !== head);
  if (other) return `${other[0]} is not the commit checked out here. Check it out, then push.`;
  const overlooked = git("ls-files", "-v")
    .split("\n")
    .some((line) => /^[a-zS] /.test(line));
  if (overlooked || git("status", "--porcelain", "--untracked-files=all") !== "") {
    return "The folder differs from the commit that would be pushed. Commit or remove the difference.";
  }
  const named = badlyNamed(refs.map(([, commit]) => commit));
  if (named.length > 0) return `${TITLE_ADVICE}\nThese commits do not:\n${named.join("\n")}`;
  return null;
}

function withoutSettings() {
  const env = { ...process.env };
  const gitNames = git("rev-parse", "--local-env-vars").split("\n");
  const siteNames = readFileSync(EXAMPLE, "utf8")
    .split("\n")
    .map((line) => line.split("=")[0]);
  for (const name of [...gitNames, ...siteNames]) delete env[name];
  return env;
}

function failedCheck() {
  const env = withoutSettings();
  return CHECKS.find(
    (check) => spawnSync("npm", ["run", check], { env, stdio: "inherit" }).status !== 0,
  );
}

function problem() {
  const refs = pushedRefs();
  if (refs.length === 0) return null;
  const refused = refusal(refs);
  if (refused) return refused;
  const failed = failedCheck();
  return failed ? `npm run ${failed} failed.` : null;
}

const found = problem();
if (found) {
  console.error(`Push stopped. ${found}`);
  process.exitCode = 1;
}
