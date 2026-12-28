import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

type Entry = Record<string, unknown>;
type Scene = {
  advisories?: Record<string, string>;
  real?: Record<string, Entry>;
  project?: Entry;
  unreachable?: boolean;
  put?: Record<string, Entry>;
  drop?: string[];
  answer?: string;
  exit?: number;
};

const SCRIPTS = path.resolve(".github/scripts");
const SCRIPT = ".github/scripts/production-audit.mjs";
const ROOM = mkdtempSync(path.join(tmpdir(), "production-audit-"));
const BIN = path.join(ROOM, "bin");
const KNOWN = { minimist: "critical" };
const HOSTILE = "node_modules/extra\n::error::made up line\r  ::stop-commands::now\u001b[2K##[x]";
const CLEAN =
  '{"auditReportVersion":2,"vulnerabilities":{},"metadata":{"vulnerabilities":{"high":0,"critical":0}}}';
let made = 0;

jest.setTimeout(30_000);

afterAll(() => rmSync(ROOM, { recursive: true, force: true, maxRetries: 3 }));

const entry = (name: string, version: string, more: Entry = {}): Entry => ({
  version,
  resolved: `https://registry.npmjs.org/${name}/-/${name}-${version}.tgz`,
  integrity: `sha512-${createHash("sha512").update(`${name}@${version}`).digest("base64")}`,
  ...more,
});
const BETA = entry("beta", "1.1.0", { dependencies: { gamma: "^1.0.0" } });
const NEEDY = { ...BETA, peerDependencies: { [HOSTILE]: "1" } };
const EPSILON = entry("epsilon", "1.0.0", { peer: true });
const ZETA = entry("zeta", "2.0.0", { peerDependencies: { eta: "^1.0.0" } });
const PROJECT = {
  name: "check-out",
  version: "1.0.0",
  dependencies: { alpha: "^1.0.0", beta: "^1.0.0" },
  devDependencies: { devtool: "^2.0.0" },
};
const PACKAGES: Record<string, Entry> = {
  "": PROJECT,
  "node_modules/alpha": entry("alpha", "1.0.0", {
    peerDependencies: { gamma: "^1.0.0", delta: "^1.0.0" },
    peerDependenciesMeta: { delta: { optional: true } },
  }),
  "node_modules/beta": BETA,
  "node_modules/devtool": entry("devtool", "2.0.0", { dev: true }),
  "node_modules/gamma": entry("gamma", "1.2.0"),
};
const STAND_IN_NPM = `#!${process.execPath}
const fs = require("node:fs");
const scene = JSON.parse(fs.readFileSync(process.env.SCENE, "utf8"));
const args = process.argv.slice(2);
fs.appendFileSync(process.env.SCENE + ".calls", JSON.stringify({ args, cwd: process.cwd() }) + "\\n");
const lock = JSON.parse(fs.readFileSync("package-lock.json", "utf8"));
lock.packages ??= Object.fromEntries(Object.entries(lock.dependencies ?? {}).map(([name, value]) => ["node_modules/" + name, value]));
if (args[0] === "install" && args.includes("--package-lock-only")) {
  const project = JSON.parse(fs.readFileSync("package.json", "utf8"));
  const kept = { "": project };
  const wanted = Object.keys({ ...project.dependencies, ...project.devDependencies });
  while (wanted.length > 0) {
    const key = "node_modules/" + wanted.pop();
    if (!lock.packages[key] || kept[key]) continue;
    kept[key] = lock.packages[key];
    wanted.push(...Object.keys(lock.packages[key].dependencies ?? {}));
  }
  for (const key of scene.drop ?? []) delete kept[key];
  lock.packages = { ...kept, ...scene.put };
  fs.writeFileSync("package-lock.json", JSON.stringify(lock, null, 2));
} else if (args[0] === "audit" && scene.unreachable) {
  console.log(JSON.stringify({ message: "request failed, reason: connect ECONNREFUSED", error: { summary: "", detail: "" } }));
  process.exit(1);
} else if (args[0] === "audit") {
  const question = Boolean(lock.packages["node_modules/minimist"]);
  const count = { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 };
  const vulnerabilities = {};
  for (const key of Object.keys(lock.packages)) {
    const name = key.replace("node_modules/", "");
    const severity = scene.advisories[name];
    if (!severity) continue;
    const via = [{ name, severity, title: "::error::##[x] Advisory for " + name, url: "https://example.invalid/advisory-" + name }];
    vulnerabilities[name] = { name, severity, via, nodes: [key] };
    count[severity] += 1;
    count.total += 1;
  }
  const report = { auditReportVersion: 2, vulnerabilities, metadata: { vulnerabilities: count } };
  console.log(question ? JSON.stringify(report) : (scene.answer ?? JSON.stringify(report)));
  const found = count.high + count.critical > 0 ? 1 : 0;
  process.exit(question ? found : (scene.exit ?? found));
} else {
  process.exit(64);
}
`;

function audit(
  scene: Scene,
  args: string[] = [],
): { passed: boolean; output: string; calls: string[][]; dir: string } {
  const dir = path.join(ROOM, `check-out-${(made += 1)}`);
  const scenePath = `${dir}.scene.json`;
  mkdirSync(dir);
  const project = { ...PROJECT, ...scene.project };
  writeFileSync(path.join(dir, "package.json"), JSON.stringify(project, null, 2));
  const lock = {
    name: "check-out",
    version: "1.0.0",
    lockfileVersion: 3,
    packages: { ...PACKAGES, "": project, ...scene.real },
  };
  writeFileSync(path.join(dir, "package-lock.json"), JSON.stringify(lock, null, 2));
  writeFileSync(scenePath, JSON.stringify({ advisories: KNOWN, ...scene }));
  writeFileSync(`${scenePath}.calls`, "");
  readFileSync(SCRIPT);
  cpSync(SCRIPTS, path.join(dir, ".github/scripts"), { recursive: true });
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: dir,
    env: { NODE_ENV: "test", PATH: `${BIN}${path.delimiter}${process.env.PATH}`, SCENE: scenePath },
    encoding: "utf8",
    timeout: 20_000,
  });
  if (result.error) throw result.error;
  const calls = readFileSync(`${scenePath}.calls`, "utf8").split("\n").filter(Boolean);
  const output = `${result.stdout}\n${result.stderr}`;
  expect(output.split("\n").filter((line) => /\p{Cc}|::|##\[/u.test(line))).toEqual([]);
  return {
    passed: result.status === 0,
    output,
    calls: calls.map((line) => [...JSON.parse(line).args, JSON.parse(line).cwd]),
    dir,
  };
}

beforeAll(() => {
  mkdirSync(BIN);
  writeFileSync(path.join(BIN, "npm"), STAND_IN_NPM, { mode: 0o755 });
});

describe("production audit", () => {
  it("passes when the known question is answered and the production list is clean", () => {
    expect(audit({})).toMatchObject({ passed: true });
  });

  it("asks npm in the design's words, away from the check-out, and leaves the check-out as it was", () => {
    const { calls, dir } = audit({});
    const flags = calls.map((call) => call.slice(0, -1).sort().join(" "));
    const install =
      "--ignore-scripts --legacy-peer-deps --no-audit --no-fund --package-lock-only install";
    const ask = "--audit-level=high --json --package-lock-only audit";
    expect(flags).toEqual([install, ask, ask]);
    for (const call of calls) expect(call.at(-1)).not.toContain(dir);
    expect(readdirSync(dir).sort()).toEqual([".github", "package-lock.json", "package.json"]);
    expect(JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"))).toEqual(PROJECT);
    expect(JSON.parse(readFileSync(path.join(dir, "package-lock.json"), "utf8")).packages).toEqual(
      PACKAGES,
    );
  });

  it("fails and names peerDependencies when the project's own package.json has that list", () => {
    const { passed, output } = audit({ project: { peerDependencies: { epsilon: "^1.0.0" } } });
    expect([passed, output]).toEqual([false, expect.stringContaining("peerDependencies")]);
  });

  it.each([
    ["a critical advisory in a package that is shipped", { gamma: "critical" }, false],
    ["a high advisory in a package that is shipped", { beta: "high" }, false],
    ["a moderate advisory in a package that is shipped", { alpha: "moderate" }, true],
    ["a critical advisory in a package used for development only", { devtool: "critical" }, true],
  ])("with %s: passes %j", (_, advisories, passes) => {
    const { passed, output } = audit({ advisories: { ...KNOWN, ...advisories } });
    expect(passed).toBe(passes);
    if (!passes) expect(output).toMatch(/(Advisory for |advisory-)(gamma|beta)/);
  });

  it.each([
    ["the service cannot be reached", { unreachable: true }],
    ["the service answers with nothing, so the known question finds nothing", { advisories: {} }],
    ["the known question is rated high, not critical", { advisories: { minimist: "high" } }],
    ["the known question is rated moderate", { advisories: { minimist: "moderate" } }],
    ["npm ends with an error although its report is clean", { exit: 1 }],
    [
      "npm ends with 0 although its report counts a high advisory",
      { advisories: { ...KNOWN, beta: "high" }, exit: 0 },
    ],
    [
      "npm ends with 0 although its report counts a critical one",
      { advisories: { ...KNOWN, gamma: "critical" }, exit: 0 },
    ],
    ["the answer is not a report", { answer: "found 0 vulnerabilities" }],
    ["the answer holds a line that writes to the log", { answer: "##[x]\n::error::made up" }],
    ["the answer is cut short", { answer: CLEAN.slice(0, -1) }],
    [
      "the answer has no counts",
      { answer: CLEAN.replace("high", "low").replace("critical", "info") },
    ],
    ["the answer holds an error beside clean counts", { answer: `{"error":{},${CLEAN.slice(1)}` }],
  ])("fails when %s", (_, scene) => {
    expect(audit(scene)).toMatchObject({ passed: false });
  });

  it.each([
    [
      "has a package at another version",
      { put: { "node_modules/beta": { ...BETA, version: "1.1.1" } } },
    ],
    [
      "has a package with another checksum",
      { put: { "node_modules/beta": { ...BETA, integrity: "sha512-other" } } },
    ],
    [
      "has a package the real lock file does not",
      { put: { "node_modules/extra": entry("extra", "1.0.0") } },
    ],
    ["lacks a name under dependencies", { drop: ["node_modules/beta"] }],
    ["has a package with a hostile name", { put: { [HOSTILE]: BETA } }],
    ["lacks a name opening a command", { project: { dependencies: { [`::${HOSTILE}`]: "1" } } }],
    ["lacks a hostile companion", { put: { "node_modules/beta": NEEDY } }],
    [
      "lacks a companion that is not optional and that the real lock file holds only as a companion",
      {
        real: {
          "node_modules/alpha": entry("alpha", "1.0.0", {
            peerDependencies: { gamma: "^1.0.0", epsilon: "^1.0.0" },
          }),
          "node_modules/epsilon": EPSILON,
        },
      },
    ],
    [
      "lacks a companion that a package further down needs",
      {
        real: {
          "node_modules/gamma": entry("gamma", "1.2.0", {
            peerDependencies: { epsilon: "^1.0.0" },
          }),
          "node_modules/epsilon": EPSILON,
        },
      },
    ],
  ])("fails when the cut-down lock file %s", (_, scene) => {
    expect(audit(scene)).toMatchObject({ passed: false });
  });

  it.each([
    ["beside it in its parent's own folder", true, "node_modules/beta/node_modules"],
    ["at the top", true, "node_modules"],
    ["only in the folder of another package", false, "node_modules/alpha/node_modules"],
  ])("with a nested package whose companion is %s: passes %j", (_, passes, folder) => {
    const nested = {
      "node_modules/beta/node_modules/zeta": ZETA,
      [`${folder}/eta`]: entry("eta", "1.0.0"),
    };
    expect(audit({ real: nested, put: nested })).toMatchObject({ passed: passes });
  });

  it("keeps the list it has checked, also when the audit then fails", () => {
    const { passed, dir } = audit({ advisories: { ...KNOWN, beta: "high" } }, ["--keep", "kept"]);
    const read = (file: string) => JSON.parse(readFileSync(path.join(dir, "kept", file), "utf8"));
    expect(passed).toBe(false);
    expect(read("package.json").devDependencies).toBeUndefined();
    expect(Object.keys(read("package-lock.json").packages)).toEqual([
      "",
      "node_modules/beta",
      "node_modules/gamma",
      "node_modules/alpha",
    ]);
  });

  it("keeps no list that fails the checks", () => {
    const { passed, dir } = audit({ drop: ["node_modules/beta"] }, ["--keep", "kept"]);
    expect([passed, readdirSync(dir)]).toEqual([false, expect.not.arrayContaining(["kept"])]);
  });

  it.each([[["--keep"]], [["--other", "kept"]], [["--keep", "kept", "more"]]])(
    "fails on the options %j",
    (args) => {
      expect(audit({}, args)).toMatchObject({ passed: false, calls: [] });
    },
  );
});
