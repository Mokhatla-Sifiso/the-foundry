import { execFileSync } from "node:child_process";

const TITLE_PATTERN =
  /^(build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)(\([a-z0-9][a-z0-9 ,./-]*\))?!?: \S.*$/;
const MAX_CHANGED_LINES = 400;
const NOT_COUNTED = "package-lock.json";
const LARGEST_SHOWN = 5;

const printable = (text) => text.replace(/\p{Cc}/gu, "?");
const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

function changedFiles() {
  const fields = git("diff", "--numstat", "-z", "--find-renames", "HEAD^1", "HEAD").split("\0");
  const files = [];
  for (let at = 0; fields[at]; at += 1) {
    const [, added, removed, path] = /^(-|\d+)\t(-|\d+)\t([\s\S]*)$/.exec(fields[at]);
    const name = path === "" ? fields[(at += 2)] : path;
    const lines = added === "-" ? null : Number(added) + Number(removed);
    files.push({ name, lines });
  }
  return files;
}

function sizeProblem() {
  const parents = git("rev-list", "--parents", "-n", "1", "HEAD").trim().split(" ").length - 1;
  if (parents !== 2) {
    return `The size cannot be counted: the commit needs two parents and has ${parents}.`;
  }
  const files = changedFiles();
  const counted = files.filter(({ name }) => name !== NOT_COUNTED);
  const withLines = counted.filter(({ lines }) => lines !== null);
  const total = withLines.reduce((sum, { lines }) => sum + lines, 0);
  console.log(`Changed lines: ${total} of at most ${MAX_CHANGED_LINES}.`);
  const left = files.find(({ name }) => name === NOT_COUNTED);
  if (left) console.log(`Not counted: ${left.name}, ${left.lines ?? 0} lines.`);
  for (const { name } of counted.filter(({ lines }) => lines === null)) {
    console.log(`No lines to count: ${printable(name)}`);
  }
  if (total <= MAX_CHANGED_LINES) return null;
  const largest = withLines.sort((a, b) => b.lines - a.lines).slice(0, LARGEST_SHOWN);
  for (const { name, lines } of largest) console.log(`${lines} lines: ${printable(name)}`);
  return `The change is too large: ${total} lines. Split it into smaller pull requests.`;
}

function titleProblem(title) {
  console.log(`Title: ${printable(title)}`);
  if (TITLE_PATTERN.test(title)) return null;
  return "The title must read as type(scope): what changed, for example fix(proxy): keep the gate.";
}

const problems = [titleProblem(process.env.PR_TITLE ?? ""), sizeProblem()].filter(Boolean);
for (const problem of problems) console.error(problem);
process.exitCode = problems.length === 0 ? 0 : 1;
