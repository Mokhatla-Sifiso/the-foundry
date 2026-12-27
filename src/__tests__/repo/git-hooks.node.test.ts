import { spawnSync } from "node:child_process";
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

const ROOM = mkdtempSync(path.join(tmpdir(), "git-hooks-"));
const GOOD = "feat(app): change the source";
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
const CHECK = `
import { appendFileSync, readFileSync } from "node:fs";
const kind = process.argv[2];
const { DATABASE_URL = "", GIT_DIR = "" } = process.env;
appendFileSync(process.env.CHECKS_RUN, JSON.stringify({ kind, DATABASE_URL, GIT_DIR }) + "\\n");
process.exit(readFileSync("source.txt", "utf8").includes(kind + "-fault") ? 1 : 0);
`;
let made = 0;

jest.setTimeout(60_000);

afterAll(() => rmSync(ROOM, { recursive: true, force: true, maxRetries: 3 }));

interface Result {
  passed: boolean;
  output: string;
}

function makeCopy() {
  const room = path.join(ROOM, `case-${(made += 1)}`);
  const dir = path.join(room, "copy");
  const remote = path.join(room, "remote.git");
  const log = path.join(room, "checks-run");
  const git = (args: string[], env: Record<string, string> = {}): Result => {
    const result = spawnSync("git", args, {
      cwd: dir,
      env: { ...ENV, CHECKS_RUN: log, ...env },
      encoding: "utf8",
      timeout: 30_000,
    });
    if (result.error) throw result.error;
    return { passed: result.status === 0, output: `${result.stdout}\n${result.stderr}` };
  };
  const must = (...args: string[]): string => {
    const { passed, output } = git(args);
    if (!passed) throw new Error(output);
    return output.trim();
  };
  const write = (name: string, text: string): void => writeFileSync(path.join(dir, name), text);
  const commit = (text: string, message = GOOD): Result => {
    write("source.txt", text);
    must("add", "--all");
    return git(["commit", "--quiet", "--message", message]);
  };
  const push = (ref = "main", env: Record<string, string> = {}): Result =>
    git(["push", "--quiet", "origin", ref], env);
  const onRemote = (): string => must("ls-remote", "origin", "refs/heads/main").split("\t")[0];
  const checksRun = (): { kind: string; DATABASE_URL: string; GIT_DIR: string }[] =>
    existsSync(log)
      ? readFileSync(log, "utf8")
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line))
      : [];

  mkdirSync(path.join(dir, ".github/scripts"), { recursive: true });
  spawnSync("git", ["init", "--quiet", "--bare", remote], { env: ENV });
  must("init", "--quiet", "--initial-branch", "main");
  must("remote", "add", "origin", remote);
  cpSync(".githooks", path.join(dir, ".githooks"), { recursive: true });
  cpSync(".github/scripts", path.join(dir, ".github/scripts"), { recursive: true });
  must("config", "core.hooksPath", ".githooks");
  write("check.mjs", CHECK);
  write(".gitignore", ".env\n.env.local\n");
  write(".env.example", "DATABASE_URL=\n");
  write(
    "package.json",
    JSON.stringify({
      scripts: { typecheck: "node check.mjs types", test: "node check.mjs tests" },
    }),
  );
  const editorWriting = (message: string): string => {
    const file = path.join(room, "editor.sh");
    writeFileSync(path.join(room, "message"), message);
    writeFileSync(file, `#!/bin/sh\ncat "${path.join(room, "message")}" > "$1"\n`, { mode: 0o755 });
    return file;
  };
  const at =
    (folder: string): typeof git =>
    (args, env) =>
      git(["-C", folder, ...args], env);
  return { room, git, must, write, commit, push, onRemote, checksRun, editorWriting, at };
}

describe("the commit message hook", () => {
  it.each([GOOD, "fix: keep the gate", "chore(deps)!: update a package"])(
    "lets %s through",
    (message) => {
      expect(makeCopy().commit("one", message).passed).toBe(true);
    },
  );

  it.each(["changed things", "feat:no space", "Feat(app): capital type", "wip"])(
    "stops %s",
    (message) => {
      const result = makeCopy().commit("one", message);
      expect(result.passed).toBe(false);
      expect(result.output).toContain("type(scope): what changed");
    },
  );

  it("judges a first line that starts with # when no editor will strip it", () => {
    const copy = makeCopy();
    copy.write("source.txt", "one");
    copy.must("add", "--all");
    const result = copy.git(["commit", "--quiet", "-m", "#junk", "-m", GOOD]);
    expect(result.passed).toBe(false);
    expect(result.output).toContain("type(scope): what changed");
  });

  it("passes over the comment lines an editor leaves, which Git strips", () => {
    const copy = makeCopy();
    copy.write("source.txt", "one");
    copy.must("add", "--all");
    const editor = copy.editorWriting(`# a note\n${GOOD}\n`);
    expect(copy.git(["commit", "--quiet"], { GIT_EDITOR: editor }).passed).toBe(true);
    expect(copy.must("log", "-1", "--format=%s")).toBe(GOOD);
  });

  it("reads the first line that holds text, after a blank one", () => {
    const copy = makeCopy();
    copy.write("source.txt", "one");
    copy.must("add", "--all");
    const result = copy.git(["commit", "--quiet", "--cleanup=verbatim", "-m", `\n${GOOD}`]);
    expect(result.passed).toBe(true);
  });

  it("stops an empty message, which Git would take when asked to", () => {
    const copy = makeCopy();
    copy.write("source.txt", "one");
    copy.must("add", "--all");
    const result = copy.git(["commit", "--quiet", "--allow-empty-message", "-m", ""]);
    expect(result.passed).toBe(false);
    expect(result.output).toContain("type(scope): what changed");
  });

  it("lets a merge keep the message Git writes", () => {
    const copy = makeCopy();
    copy.commit("one");
    copy.must("switch", "--quiet", "--create", "side");
    copy.write("side.txt", "side");
    copy.must("add", "--all");
    copy.must("commit", "--quiet", "--message", GOOD);
    copy.must("switch", "--quiet", "main");
    copy.commit("two");
    expect(copy.git(["merge", "--no-edit", "side"]).passed).toBe(true);
  });
});

describe("the hook before a push", () => {
  it("runs the type check and the tests, and lets a sound commit through", () => {
    const copy = makeCopy();
    copy.commit("sound");
    expect(copy.push().passed).toBe(true);
    expect(copy.onRemote()).toBe(copy.must("rev-parse", "HEAD"));
    expect(copy.checksRun().map(({ kind }) => kind)).toEqual(["types", "tests"]);
  });

  it.each(["types-fault", "tests-fault"])("stops a commit with a %s", (fault) => {
    const copy = makeCopy();
    copy.commit(fault);
    expect(copy.push().passed).toBe(false);
    expect(copy.onRemote()).toBe("");
  });

  it("stops a broken commit hidden behind a corrected file", () => {
    const copy = makeCopy();
    copy.commit("types-fault");
    copy.write("source.txt", "corrected and not committed");
    const result = copy.push();
    expect(result.passed).toBe(false);
    expect(result.output).toContain("differs from the commit");
  });

  it("stops when a file that is not tracked lies in the folder", () => {
    const copy = makeCopy();
    copy.commit("sound");
    copy.write("left-over.ts", "");
    expect(copy.push().passed).toBe(false);
  });

  it.each(["--assume-unchanged", "--skip-worktree"])(
    "stops when Git has been told to overlook a changed file with %s",
    (flag) => {
      const copy = makeCopy();
      copy.commit("types-fault");
      copy.must("update-index", flag, "source.txt");
      copy.write("source.txt", "corrected and overlooked");
      expect(copy.push().passed).toBe(false);
    },
  );

  it("sees a file that is not tracked although Git is set to hide such files", () => {
    const copy = makeCopy();
    copy.commit("sound");
    copy.must("config", "status.showUntrackedFiles", "no");
    copy.write("left-over.ts", "");
    expect(copy.push().passed).toBe(false);
  });

  it.each([
    ["main", "side"],
    ["side", "main"],
  ])("compares every ref of a push, here %s then %s", (first, second) => {
    const copy = makeCopy();
    copy.commit("first");
    copy.must("branch", "side");
    copy.commit("second");
    const result = copy.git(["push", "--quiet", "origin", first, second]);
    expect(result.passed).toBe(false);
    expect(result.output).toContain("refs/heads/side is not the commit checked out");
  });

  it("lets an annotated tag on the checked-out commit through", () => {
    const copy = makeCopy();
    copy.commit("sound");
    copy.must("tag", "--annotate", "--message", "a tag", "v1");
    expect(copy.push("v1").passed).toBe(true);
  });

  it("stops a commit that is not the one checked out", () => {
    const copy = makeCopy();
    copy.commit("types-fault");
    copy.must("switch", "--quiet", "--create", "side");
    copy.commit("sound");
    const result = copy.push("main");
    expect(result.passed).toBe(false);
    expect(result.output).toContain("not the commit checked out");
  });

  it("stops a push that holds an earlier commit whose message breaks the rule", () => {
    const copy = makeCopy();
    copy.write("source.txt", "one");
    copy.must("add", "--all");
    copy.must("commit", "--quiet", "--no-verify", "--message", "changed things");
    copy.commit("sound");
    const result = copy.push();
    expect(result.passed).toBe(false);
    expect(result.output).toContain("changed things");
    expect(result.output).toContain("type(scope): what changed");
    expect(copy.onRemote()).toBe("");
    expect(copy.checksRun()).toEqual([]);
  });

  it("judges only the commits that no remote holds yet", () => {
    const copy = makeCopy();
    copy.write("source.txt", "one");
    copy.must("add", "--all");
    copy.must("commit", "--quiet", "--no-verify", "--message", "changed things");
    copy.must("push", "--quiet", "--no-verify", "origin", "main");
    copy.commit("sound");
    expect(copy.push().passed).toBe(true);
  });

  it("lets a push through that holds a merge with the message Git wrote", () => {
    const copy = makeCopy();
    copy.commit("one");
    copy.must("switch", "--quiet", "--create", "side");
    copy.write("side.txt", "side");
    copy.must("add", "--all");
    copy.must("commit", "--quiet", "--message", GOOD);
    copy.must("switch", "--quiet", "main");
    copy.commit("two");
    copy.must("merge", "--quiet", "--no-edit", "side");
    expect(copy.push().passed).toBe(true);
  });

  it.each([".env", ".env.local", ".env.production", ".env.test.local", ".ENV.LOCAL", ".Env.local"])(
    "stops, and runs nothing, when the copy holds %s",
    (name) => {
      const copy = makeCopy();
      copy.commit("sound");
      copy.write(name, "DATABASE_URL=made-up\n");
      const result = copy.push();
      expect(result.passed).toBe(false);
      expect(result.output).toContain(`This copy holds ${name}`);
      expect(copy.checksRun()).toEqual([]);
    },
  );

  it("gives the checks no setting from the shell and no address of this repository", () => {
    const copy = makeCopy();
    copy.commit("sound");
    expect(copy.push("main", { DATABASE_URL: "made-up" }).passed).toBe(true);
    expect(copy.checksRun()).toEqual([
      { kind: "types", DATABASE_URL: "", GIT_DIR: "" },
      { kind: "tests", DATABASE_URL: "", GIT_DIR: "" },
    ]);
  });

  it("gives the checks no address of the repository from a linked work tree", () => {
    const copy = makeCopy();
    copy.commit("sound");
    const linked = path.join(copy.room, "linked");
    copy.must("worktree", "add", "--quiet", "-b", "other", linked);
    expect(copy.at(linked)(["push", "--quiet", "origin", "other"]).passed).toBe(true);
    expect(copy.checksRun().map(({ GIT_DIR }) => GIT_DIR)).toEqual(["", ""]);
  });

  it("lets a branch be deleted without running the checks", () => {
    const copy = makeCopy();
    copy.commit("sound");
    copy.push();
    copy.must("push", "--quiet", "--no-verify", "origin", "main:spare");
    copy.write("left-over.ts", "");
    expect(copy.checksRun()).toHaveLength(2);
    expect(copy.git(["push", "--quiet", "origin", ":spare"]).passed).toBe(true);
    expect(copy.checksRun()).toHaveLength(2);
  });
});
