import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const PREFIX = "push-check-";
const INSTALLED = "node_modules/.package-lock.json";
const CLIENT = "node_modules/.prisma/client/schema.prisma";
let stoppedBy = null;
let running = null;

const git = (...args) => spawnSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
export const inCommit = (commit, file) => git("show", `${commit}:${file}`).stdout;

const installed = (file) => (existsSync(file) ? readFileSync(file, "utf8") : "");
const packages = (text) => JSON.parse(text || "{}").packages ?? {};
const bare = (schema) => schema.replace(/\/\/.*$/gm, "").replace(/\s+/g, "");

function mismatch(commit) {
  const wanted = packages(inCommit(commit, "package-lock.json"));
  const there = packages(installed(INSTALLED));
  const names = Object.keys({ ...wanted, ...there }).filter(
    (name) => name !== "" && (there[name] || !wanted[name].optional),
  );
  return (
    names.some((name) => wanted[name]?.version !== there[name]?.version) ||
    bare(installed(CLIENT)) !== bare(inCommit(commit, "prisma/schema.prisma"))
  );
}

function remove(checkout) {
  rmSync(path.join(checkout, "node_modules"), { force: true });
  git("worktree", "remove", "--force", "--force", checkout);
  rmSync(path.dirname(checkout), { recursive: true, force: true });
}

function isRunning(pid) {
  try {
    return process.kill(pid, 0);
  } catch (error) {
    return error.code === "EPERM";
  }
}

function removeLeftovers() {
  const ours = new RegExp(`^worktree (.*/${PREFIX}(\\d+)-[^/]+/checkout)$`, "gm");
  for (const [, checkout, pid] of git("worktree", "list", "--porcelain").stdout.matchAll(ours)) {
    if (!isRunning(Number(pid))) remove(checkout);
  }
}

const passes = (check, cwd, env) =>
  new Promise((resolve) => {
    running = spawn("npm", ["run", check], { cwd, env, stdio: "inherit" });
    running.on("error", () => resolve(false));
    running.on("close", (status) => resolve(status === 0));
  });

async function failureIn(commit, checks, env) {
  const room = realpathSync(mkdtempSync(path.join(tmpdir(), `${PREFIX}${process.pid}-`)));
  const checkout = path.join(room, "checkout");
  const short = commit.slice(0, 7);
  try {
    const add = ["worktree", "add", "--quiet", "--detach", checkout, commit];
    const made = git("-c", "core.hooksPath=/dev/null", ...add);
    if (made.status !== 0) return `No clean checkout of ${short} could be made: ${made.stderr}`;
    symlinkSync(path.resolve("node_modules"), path.join(checkout, "node_modules"));
    if (mismatch(commit)) {
      console.error(`Note: the installed packages do not match ${short}: the pipeline may differ.`);
    }
    for (const check of checks) {
      await new Promise(setImmediate);
      if (stoppedBy) return "The push was broken off.";
      if (!(await passes(check, checkout, env))) return `npm run ${check} failed on ${short}.`;
    }
    return null;
  } finally {
    remove(checkout);
  }
}

export async function failedCheck(commits, checks, environment) {
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, () => {
      stoppedBy = signal;
      running?.kill(signal);
    });
  }
  removeLeftovers();
  for (const commit of commits) {
    const failure = await failureIn(commit, checks, environment(commit));
    if (failure) return failure;
  }
  return stoppedBy ? "The push was broken off." : null;
}
