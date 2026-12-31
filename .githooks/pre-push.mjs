import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { TITLE_ADVICE, TITLE_PATTERN } from "../.github/scripts/title-rule.mjs";
import { failedCheck, inCommit } from "./clean-checkout.mjs";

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

function refusal(commits) {
  const settings = commits
    .flatMap((commit) => git("ls-tree", "--name-only", commit).split("\n"))
    .filter((name) => SETTINGS.test(name) && name !== EXAMPLE);
  if (settings.length > 0) {
    return `A pushed commit holds ${settings[0]}. A settings file is not pushed or tested.`;
  }
  if (commits.some((commit) => inCommit(commit, EXAMPLE) === "")) {
    return "A pushed commit holds no .env.example, so the settings to take away are not known.";
  }
  if (!existsSync("node_modules")) return "No packages are installed here. Run npm ci, then push.";
  const named = badlyNamed(commits);
  if (named.length > 0) return `${TITLE_ADVICE}\nThese commits do not:\n${named.join("\n")}`;
  return null;
}

function withoutSettings(commit) {
  const env = { ...process.env };
  const gitNames = git("rev-parse", "--local-env-vars").split("\n");
  const siteNames = inCommit(commit, EXAMPLE)
    .split("\n")
    .map((line) => line.split("=")[0]);
  for (const name of [...gitNames, ...siteNames]) delete env[name];
  return env;
}

async function problem() {
  const refs = pushedRefs();
  if (refs.length === 0) return null;
  const commits = [...new Set(refs.map(([, commit]) => git("rev-parse", `${commit}^{commit}`)))];
  return refusal(commits) ?? (await failedCheck(commits, CHECKS, withoutSettings));
}

const found = await problem();
if (found) {
  console.error(`Push stopped. ${found}`);
  process.exitCode = 1;
}
