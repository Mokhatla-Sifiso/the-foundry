import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const SCRIPTS = path.resolve(".github/scripts");
const SCRIPT = ".github/scripts/pull-request-shape.mjs";
const ROOM = mkdtempSync(path.join(tmpdir(), "pull-request-shape-"));
const GOOD = "feat(ci): check the shape of a pull request";
const ENV: NodeJS.ProcessEnv = {
  NODE_ENV: "test",
  PATH: process.env.PATH,
  HOME: ROOM,
  GIT_CONFIG_GLOBAL: path.join(ROOM, "no-git-settings"),
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.invalid",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.invalid",
};
let made = 0;

jest.setTimeout(30_000);

afterAll(() => rmSync(ROOM, { recursive: true, force: true, maxRetries: 3 }));

const lines = (count: number, word: string): string =>
  Array.from({ length: count }, (_, i) => `${word} ${i}\n`).join("");

type Change = Record<string, string | Buffer | { moved: string } | null | false>;

function checkOut(change: Change, merged = true): string {
  const dir = path.join(ROOM, `check-out-${(made += 1)}`);
  const git = (...args: string[]): string =>
    execFileSync("git", args, { cwd: dir, env: ENV, encoding: "utf8", timeout: 20_000 });
  const write = (files: Change): void => {
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      if (text === false) git("rm", "--quiet", name);
      else if (text === null) git("mv", "moved-from.txt", name);
      else if (typeof text === "object" && "moved" in text) {
        git("mv", "moved-from.txt", name);
        writeFileSync(path.join(dir, name), text.moved);
      } else writeFileSync(path.join(dir, name), text);
    }
    git("add", "--all");
    git("commit", "--quiet", "--message", "change");
  };
  mkdirSync(dir);
  git("init", "--quiet", "--initial-branch", "main");
  write({
    "kept.txt": lines(300, "kept"),
    "moved-from.txt": lines(50, "moved"),
    "package-lock.json": lines(20, "locked"),
  });
  git("checkout", "--quiet", "-b", "change");
  write(change);
  if (merged) {
    git("checkout", "--quiet", "main");
    git("merge", "--quiet", "--no-ff", "--message", "merge", "change");
  }
  readFileSync(SCRIPT);
  cpSync(SCRIPTS, path.join(dir, ".github/scripts"), { recursive: true });
  cpSync("commitlint.config.mjs", path.join(dir, "commitlint.config.mjs"));
  return dir;
}

function run(dir: string, title?: string): { passed: boolean; output: string } {
  const env = title === undefined ? ENV : { ...ENV, PR_TITLE: title };
  const result = spawnSync(process.execPath, [SCRIPT], {
    cwd: dir,
    env,
    encoding: "utf8",
    timeout: 20_000,
  });
  if (result.error) throw result.error;
  return { passed: result.status === 0, output: `${result.stdout}\n${result.stderr}` };
}

describe("pull request shape: the title", () => {
  const marker = path.join(ROOM, "made-by-title");
  let small: string;

  beforeAll(() => {
    small = checkOut({ "small.txt": lines(3, "small") });
  });

  it.each([
    ...[
      "build",
      "chore",
      "ci",
      "docs",
      "feat",
      "fix",
      "perf",
      "refactor",
      "revert",
      "style",
      "test",
    ].map((type) => `${type}: say what changed`),
    GOOD,
    "fix(sign-up, sign-in): keep the 2 forms apart",
    "chore(deps/dev): update next.js",
    "feat!: drop the old address",
    "refactor(api)!: rename the route",
    "fix: x",
  ])("passes %j", (title) => {
    expect(run(small, title)).toMatchObject({ passed: true });
  });

  it.each([
    "Update stuff",
    "",
    "fix: ",
    "fix:no space",
    "fix:  two spaces",
    "Fix: a capital in the type",
    "feature: a type that is not in the list",
    "fix(): an empty scope",
    "fix(Api): a capital in the scope",
    "fix(aPi): a capital inside the scope",
    "fix( api): a scope that starts with a space",
    " fix: a space in front",
    "fix: two lines\nfeat: the second",
    "Update stuff\nfix: a good second line",
  ])("fails %j", (title) => {
    expect(run(small, title)).toMatchObject({ passed: false });
  });

  it("fails when there is no title at all", () => {
    expect(run(small)).toMatchObject({ passed: false });
  });

  it.each([
    ["a command in $( )", `fix: $(touch ${marker})`],
    ["a command in backticks", `fix: \`touch ${marker}\``],
    ["quotes and a semicolon", `fix: "quoted"; touch ${marker}; 'again'`],
  ])("reads %s in the title as text: it passes and runs nothing", (_, title) => {
    expect(run(small, title)).toMatchObject({ passed: true });
    expect(existsSync(marker)).toBe(false);
  });

  it("prints the title without its control characters", () => {
    const { passed, output } = run(small, "fix: a\u001b[31m red \u0007 bell");
    expect(passed).toBe(true);
    expect(output).toContain("red");
    expect(output).not.toMatch(/[\u001b\u0007]/);
  });
});

describe("pull request shape: the size", () => {
  const cut = lines(100, "kept");
  const binary = Buffer.from([0, 1, 2, 0, 255, 0, 10, 0]);

  it.each<[string, boolean, string, Change]>([
    [
      "400 lines, 200 added and 200 removed",
      true,
      "400",
      { "new.txt": lines(200, "new"), "kept.txt": cut },
    ],
    [
      "401 lines, 201 added and 200 removed",
      false,
      "401",
      { "né w.txt": lines(201, "new"), "kept.txt": cut },
    ],
    [
      "401 lines when 1 of them is in the package-lock.json of the top folder",
      true,
      "400",
      { "new.txt": lines(400, "new"), "package-lock.json": lines(21, "locked") },
    ],
    [
      "401 lines when 1 of them is in a file whose name only ends like the lock file's",
      false,
      "401",
      { "new.txt": lines(400, "new"), "my-package-lock.json": lines(1, "locked") },
    ],
    [
      "400 lines and a file moved without a change",
      true,
      "400",
      { "new.txt": lines(400, "new"), "moved-to.txt": null },
    ],
    [
      "401 lines when 40 of them are in a file that is moved and changed",
      false,
      "401",
      {
        "new.txt": lines(361, "new"),
        "moved-to.txt": { moved: lines(30, "moved") + lines(20, "changed") },
      },
    ],
    [
      "401 lines when 300 of them are a file that is deleted",
      false,
      "401",
      { "new.txt": lines(101, "new"), "kept.txt": false },
    ],
    [
      "401 lines of a migration",
      false,
      "401",
      { "prisma/migrations/1_add/migration.sql": lines(401, "sql") },
    ],
    [
      "400 lines in five files and a picture, which is named",
      true,
      "picture.png",
      {
        ...Object.fromEntries(["a", "b", "c", "d", "e"].map((n) => [`${n}.txt`, lines(80, n)])),
        "picture.png": binary,
      },
    ],
  ])("%s: passes %j, and the output holds %j", (_, passes, shown, change) => {
    const { passed, output } = run(checkOut(change), GOOD);
    expect(passed).toBe(passes);
    expect(output).toContain(shown);
  });

  it.each([
    "web/package-lock.json",
    "apps/web/package-lock.json",
    "packages/a/b/package-lock.json",
    "docs/package-lock.json/package-lock.json",
    "docs/package-lock.json/notes.txt",
    "package-lock.json.bak",
    ".package-lock.json",
    "package-lock.jsonc",
    "package.json",
    "npm-shrinkwrap.json",
    "yarn.lock",
    "pnpm-lock.yaml",
  ])("counts a line in %j: 400 other lines and that one fail as 401", (name) => {
    const change = { "new.txt": lines(400, "new"), [name]: lines(1, "locked") };
    const { passed, output } = run(checkOut(change), GOOD);
    expect(passed).toBe(false);
    expect(output).toContain("401");
  });

  it("names the lock file it leaves out, with its lines", () => {
    const change = { "new.txt": lines(400, "new"), "package-lock.json": lines(57, "locked") };
    const { passed, output } = run(checkOut(change), GOOD);
    expect(passed).toBe(true);
    expect(output).toContain("Changed lines: 400 of");
    expect(output).toMatch(/^(?=.*\b37\b).*package-lock\.json.*$/m);
  });

  it("does not name a lock file when none changed", () => {
    expect(run(checkOut({ "small.txt": lines(3, "small") }), GOOD).output).not.toContain("lock");
  });

  it("names the largest file when it fails", () => {
    const change = { "largest né w.txt": lines(350, "new"), "smaller.txt": lines(60, "new") };
    const { passed, output } = run(checkOut(change), GOOD);
    expect(passed).toBe(false);
    expect(output).toContain("410");
    expect(output).toContain("largest né w.txt");
  });

  it("fails, and says why, when the commit does not have two parents", () => {
    const { passed, output } = run(checkOut({ "small.txt": lines(3, "small") }, false), GOOD);
    expect(passed).toBe(false);
    expect(output).toMatch(/parent/i);
  });
});
