import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const CUT_DOWN = [
  "install",
  "--package-lock-only",
  "--ignore-scripts",
  "--legacy-peer-deps",
  "--no-audit",
  "--no-fund",
];
const AUDIT = ["audit", "--package-lock-only", "--audit-level=high", "--json"];
const KNOWN = { name: "minimist", version: "0.0.8", severity: "critical" };
const BLOCKING = ["high", "critical"];
const ROOM = process.env.RUNNER_TEMP || tmpdir();

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const printable = (text) => String(text).replace(/\p{Cc}|::|##\[/gu, "?");
const printableLines = (text) =>
  String(text)
    .split(/\r\n|\r|\n/)
    .map(printable)
    .join("\n");

function folderWith(manifest, lock) {
  const folder = mkdtempSync(path.join(ROOM, "production-audit-"));
  writeFileSync(path.join(folder, "package.json"), JSON.stringify(manifest, null, 2));
  writeFileSync(path.join(folder, "package-lock.json"), JSON.stringify(lock, null, 2));
  return folder;
}

function npm(folder, args) {
  const result = spawnSync("npm", args, {
    cwd: folder,
    encoding: "utf8",
    timeout: 120_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  return result;
}

function audit(folder) {
  const { status, stdout, stderr } = npm(folder, AUDIT);
  let report;
  try {
    report = JSON.parse(stdout);
  } catch {
    throw new Error(`npm audit gave no report (exit ${status}): ${stdout}${stderr}`);
  }
  const counts = report?.metadata?.vulnerabilities;
  if (report.error || !BLOCKING.every((severity) => Number.isInteger(counts?.[severity]))) {
    throw new Error(`npm audit gave no complete report (exit ${status}): ${stdout}${stderr}`);
  }
  return { status, counts, found: Object.values(report.vulnerabilities ?? {}) };
}

function askKnownQuestion() {
  const project = {
    name: "known-question",
    version: "1.0.0",
    dependencies: { [KNOWN.name]: KNOWN.version },
  };
  const packages = { "": project, [`node_modules/${KNOWN.name}`]: { version: KNOWN.version } };
  const folder = folderWith(project, { ...project, lockfileVersion: 3, packages });
  const { found } = audit(folder);
  if (!found.some(({ name, severity }) => name === KNOWN.name && severity === KNOWN.severity)) {
    throw new Error(
      `The audit service did not report ${KNOWN.name} ${KNOWN.version} as ${KNOWN.severity}, so it cannot be believed.`,
    );
  }
}

function isThere(packages, from, name) {
  let base = from;
  while (!packages[`${base}/node_modules/${name}`]) {
    const parent = base.lastIndexOf("/node_modules/");
    if (parent < 0) return Boolean(packages[`node_modules/${name}`]);
    base = base.slice(0, parent);
  }
  return true;
}

function cutDownProblems(project, real, kept) {
  const altered = Object.entries(kept)
    .filter(([key]) => key !== "")
    .filter(
      ([key, { version, integrity }]) =>
        real[key]?.version !== version || real[key]?.integrity !== integrity,
    )
    .map(([key]) => `${printable(key)} is not as in package-lock.json.`);
  const absent = Object.keys(project.dependencies ?? {})
    .filter((name) => !kept[`node_modules/${name}`])
    .map((name) => `${printable(name)} is under dependencies and is not in the list.`);
  const companions = Object.entries(kept)
    .filter(([key]) => key !== "")
    .flatMap(([key, { peerDependencies = {}, peerDependenciesMeta = {} }]) =>
      Object.keys(peerDependencies)
        .filter((name) => !peerDependenciesMeta[name]?.optional && !isThere(kept, key, name))
        .map((name) => `${printable(key)} needs ${printable(name)}, which is not in the list.`),
    );
  return [...altered, ...absent, ...companions];
}

function keepFolder([option, folder, ...rest]) {
  if (option === undefined) return null;
  if (option === "--keep" && folder && rest.length === 0) return path.resolve(folder);
  throw new Error("The only option is --keep followed by a folder.");
}

function keep(from, to) {
  mkdirSync(to, { recursive: true });
  for (const file of ["package.json", "package-lock.json"]) {
    copyFileSync(path.join(from, file), path.join(to, file));
  }
}

function shippedList() {
  const project = readJson("package.json");
  delete project.devDependencies;
  if (project.peerDependencies) {
    throw new Error("package.json has peerDependencies, which this audit does not cover.");
  }
  const lock = readJson("package-lock.json");
  const folder = folderWith(project, lock);
  const { status, stdout, stderr } = npm(folder, CUT_DOWN);
  if (status !== 0) throw new Error(`npm could not cut the lock file down: ${stdout}${stderr}`);
  const kept = readJson(path.join(folder, "package-lock.json")).packages;
  const problems = cutDownProblems(project, lock.packages, kept);
  if (problems.length > 0) throw new Error(problems.join("\n"));
  console.log(`Shipped packages: ${Object.keys(kept).filter((key) => key !== "").length}.`);
  return folder;
}

function report({ name, severity, via = [] }) {
  console.log(`${severity}: ${printable(name)}`);
  for (const cause of via) {
    const text = typeof cause === "string" ? `through ${cause}` : `${cause.title} ${cause.url}`;
    console.log(`  ${printable(text)}`);
  }
}

try {
  const wanted = keepFolder(process.argv.slice(2));
  const folder = shippedList();
  if (wanted) keep(folder, wanted);
  askKnownQuestion();
  const { status, counts, found } = audit(folder);
  console.log(`Critical: ${counts.critical}. High: ${counts.high}.`);
  found.filter(({ severity }) => BLOCKING.includes(severity)).forEach(report);
  if (status !== 0 || BLOCKING.some((severity) => counts[severity] !== 0)) {
    throw new Error("The shipped packages did not pass the audit.");
  }
} catch (error) {
  console.error(printableLines(error.message));
  process.exitCode = 1;
}
