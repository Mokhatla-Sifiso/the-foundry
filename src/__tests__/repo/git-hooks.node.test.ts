import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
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
let made = 0;

jest.setTimeout(60_000);

interface Result {
  passed: boolean;
  output: string;
}

function makeCopy() {
  const room = path.join(ROOM, `case-${(made += 1)}`);
  const dir = path.join(room, "copy");
  const git = (args: string[], env: Record<string, string> = {}): Result => {
    const result = spawnSync("git", args, {
      cwd: dir,
      env: { ...ENV, ...env },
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
  mkdirSync(path.join(dir, ".github/scripts"), { recursive: true });
  must("init", "--quiet", "--initial-branch", "main");
  cpSync(".githooks", path.join(dir, ".githooks"), { recursive: true });
  cpSync(".github/scripts", path.join(dir, ".github/scripts"), { recursive: true });
  must("config", "core.hooksPath", ".githooks");
  const editorWriting = (message: string): string => {
    const file = path.join(room, "editor.sh");
    writeFileSync(path.join(room, "message"), message);
    writeFileSync(file, `#!/bin/sh\ncat "${path.join(room, "message")}" > "$1"\n`, { mode: 0o755 });
    return file;
  };
  return { git, must, write, commit, editorWriting };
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
