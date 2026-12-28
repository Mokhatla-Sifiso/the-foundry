import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { readFileSync } from "node:fs";

interface Seen {
  fault?: string;
  functions?: string[];
  asked?: string[];
  models?: string[];
  check?: string;
  verdict?: string;
  later?: string[];
}

const LIMIT_MS = 30_000;
const WORDS = "DATABASE_URL is not set. Add it to .env.local (pooled Neon connection string).";
const ADDRESS = "postgres://user:pass@127.0.0.1:2/db";
const USED = ["sendVerificationOTP", "signInEmailOTP", "signOut", "getSession"];
const TABLES = ["User", "Session", "Account", "Verification"];
const GUARD = `require("node:net").Socket.prototype.connect = function () {
  console.log("the test refused a connection");
  process.exit(86);
};`;
const SERVER = `${GUARD}
const Module = require("node:module");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { ModuleKind, ScriptTarget, transpileModule } = require("typescript");
Module._extensions[".ts"] = (module, file) =>
  module._compile(
    transpileModule(readFileSync(file, "utf8"), {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }).outputText,
    file,
  );
const found = Module._resolveFilename;
Module._resolveFilename = (request, ...rest) =>
  found(request.startsWith("@/") ? resolve("src", request.slice(2)) : request, ...rest);
const [step, later] = process.argv.slice(1);
const seen = {};
const { db } = require(resolve("src/lib/db.ts"));
const ask = (name) => {
  try {
    return typeof db[name];
  } catch (error) {
    return error.message;
  }
};
const load = async () => {
  if (step === "a column less") {
    const { fields } = db._runtimeDataModel.models.Session;
    fields.splice(fields.findIndex(({ name }) => name === "token"), 1);
  }
  const { auth } = require(resolve("src/lib/auth/server.ts"));
  const { checkSchema } = await auth.$context;
  seen.functions = Object.keys(auth.api).filter((name) => typeof auth.api[name] === "function");
  seen.check = typeof checkSchema;
  if (checkSchema)
    seen.verdict = await Promise.resolve(checkSchema()).then(
      () => "passes",
      (error) => error.message,
    );
};
load()
  .catch((error) => {
    seen.fault = error.message;
  })
  .then(() => {
    seen.asked = ["user", "session", "verification", "$connect"].map(ask);
    if (process.env.DATABASE_URL) seen.models = Object.keys(db._runtimeDataModel.models);
    if (later) {
      process.env.DATABASE_URL = later;
      seen.later = ["user", "session", "_runtimeDataModel"].map(ask);
    }
    console.log(JSON.stringify(seen));
  });`;

const run = (script: string, env: Record<string, string> = {}, ...steps: string[]) =>
  spawnSync(process.execPath, ["-e", script, ...steps], {
    env: { NODE_ENV: "test", PATH: process.env.PATH, ...env },
    encoding: "utf8",
    timeout: LIMIT_MS,
    killSignal: "SIGKILL",
  });
const seenIn = ({ stdout }: SpawnSyncReturns<string>): Seen =>
  JSON.parse(stdout.trim().split("\n").pop() || "{}");

describe("the sign-in settings with the real database file and the real client", () => {
  let none: SpawnSyncReturns<string>;
  let set: SpawnSyncReturns<string>;
  let less: SpawnSyncReturns<string>;

  beforeAll(() => {
    none = run(SERVER, {}, "", ADDRESS);
    set = run(SERVER, { DATABASE_URL: ADDRESS });
    less = run(SERVER, { DATABASE_URL: ADDRESS }, "a column less");
  }, 4 * LIMIT_MS);

  it("load without DATABASE_URL and open no connection", () => {
    expect(seenIn(none).fault).toBeUndefined();
    expect(none).toMatchObject({ status: 0, signal: null });
    expect(USED.filter((name) => !seenIn(none).functions?.includes(name))).toEqual([]);
  });

  it("leave every question to the database failing with today's words after that load", () => {
    expect(seenIn(none).asked).toEqual([WORDS, WORDS, WORDS, WORDS]);
  });

  it("use an address that is set only after the load", () => {
    expect(seenIn(none).later).toEqual(["object", "object", "object"]);
    expect(none).toMatchObject({ status: 0, signal: null });
  });

  it("load with an address, open no connection and find the client's own model", () => {
    expect(seenIn(set).fault).toBeUndefined();
    expect(set).toMatchObject({ status: 0, signal: null });
    expect(seenIn(set).asked).toEqual(["object", "object", "object", "function"]);
    expect(TABLES.filter((name) => !seenIn(set).models?.includes(name))).toEqual([]);
  });

  it("have the library's own check of its tables, and it passes", () => {
    expect(seenIn(set)).toMatchObject({ check: "function", verdict: "passes" });
  });

  it("have that check refuse a client whose model lacks a column", () => {
    expect(seenIn(less).check).toBe("function");
    expect(seenIn(less).verdict).toMatch(/session[^]*token/i);
    expect(less).toMatchObject({ status: 0, signal: null });
  });

  it("are refused any connection by the test", () => {
    expect(run(`${GUARD}\nfetch("http://127.0.0.1:2");`)).toMatchObject({
      status: 86,
      signal: null,
    });
  });
});

describe("the sign-in library", () => {
  it("is better-auth 1.7.30 exactly, in package.json and in the lock", () => {
    const { dependencies } = JSON.parse(readFileSync("package.json", "utf8"));
    const { packages } = JSON.parse(readFileSync("package-lock.json", "utf8"));
    expect([
      dependencies["better-auth"],
      packages[""].dependencies["better-auth"],
      packages["node_modules/better-auth"].version,
    ]).toEqual(["1.7.30", "1.7.30", "1.7.30"]);
  });
});
