import { execFileSync, spawnSync, type SpawnSyncReturns } from "node:child_process";
import { readFileSync } from "node:fs";

type Handler = (request: Request) => Response | Promise<Response>;

const ROUTE = "src/app/api/auth/[...all]/route.ts";
const LIMIT_MS = 30_000;
const PATHS = `/sign-in/social /callback/:id /get-session /sign-out /sign-up/email /sign-in/email
  /reset-password /verify-password /verify-email /send-verification-email /change-email
  /change-password /update-session /update-user /delete-user /request-password-reset
  /reset-password/:token /list-sessions /revoke-session /revoke-sessions /revoke-other-sessions
  /link-social /list-accounts /delete-user/callback /unlink-account /refresh-token
  /get-access-token /account-info /email-otp/send-verification-otp
  /email-otp/check-verification-otp /email-otp/verify-email /sign-in/email-otp
  /email-otp/request-password-reset /forget-password/email-otp /email-otp/reset-password
  /email-otp/request-email-change /email-otp/change-email /ok /error`.split(/\s+/);
const ASKED = [...PATHS.map((path) => path.replace(/:\w+/, "made-up")), "/made-up"];
const METHODS = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"];
const USED = ["sendVerificationOTP", "signInEmailOTP", "signOut", "getSession"];
const BODY = JSON.stringify({ email: "someone@firm.invalid", otp: "123456", type: "sign-in" });
const SITE = execFileSync("git", ["ls-files", "src"], { encoding: "utf8" })
  .split("\n")
  .filter((file) => file && !/^src\/__tests__\/|\.test\.tsx?$/.test(file));
const GUARD = `require("node:net").Socket.prototype.connect = function () {
  console.log("the test refused a connection");
  process.exit(86);
};`;
const LIBRARY = `${GUARD}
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
const client = resolve("src/lib/db.ts");
require.cache[client] = Object.assign(new Module(client), { exports: { db: {} }, loaded: true });
const { api } = require(resolve("src/lib/auth/server.ts")).auth;
const functions = Object.keys(api).filter((name) => typeof api[name] === "function");
const paths = Object.values(api).flatMap(({ path }) => (path ? [path] : []));
console.log(JSON.stringify({ functions, paths }));`;

const mockLoaded: string[] = [];
jest.mock("@/lib/auth/server", () => {
  mockLoaded.push("@/lib/auth/server");
  return { auth: { handler: ({ url }: Request): Response => new Response(`the library, ${url}`) } };
});
jest.mock("better-auth/next-js", () => {
  mockLoaded.push("better-auth/next-js");
  return { toNextJsHandler: (handler: Handler) => ({ GET: handler, POST: handler }) };
});

const route = (): Record<string, Handler | undefined> =>
  jest.requireActual("@/app/api/auth/[...all]/route");
const run = (script: string): SpawnSyncReturns<string> =>
  spawnSync(process.execPath, ["-e", script], {
    env: { NODE_ENV: "test", PATH: process.env.PATH },
    encoding: "utf8",
    timeout: LIMIT_MS,
    killSignal: "SIGKILL",
  });

describe("the library's own routes, which no page uses", () => {
  it.each(ASKED.flatMap((path) => ["GET", "POST"].map((method) => [method, path])))(
    "%s /api/auth%s answers an empty 404 marked no-store",
    async (method, path) => {
      const answer = await route()[method]?.(
        new Request(`http://localhost:3000/api/auth${path}`, {
          method,
          ...(method === "POST" && { headers: { "content-type": "application/json" }, body: BODY }),
        }),
      );
      expect(answer?.status).toBe(404);
      expect(await answer?.text()).toBe("");
      expect(answer?.headers.get("cache-control")).toBe("no-store");
    },
  );

  it("has a handler for GET and POST only, and neither takes the request", () => {
    expect(METHODS.filter((method) => method in route())).toEqual(["GET", "POST"]);
    expect([route().GET?.length, route().POST?.length]).toEqual([0, 0]);
  });

  it("imports nothing, and has loaded no part of the library after all of that", () => {
    expect(readFileSync(ROUTE, "utf8")).not.toMatch(/\b(import|require)\b/);
    expect(mockLoaded).toEqual([]);
  });

  it("is not opened again by any file of the site, and none uses the browser client", () => {
    const named = /toNextJsHandler|auth\.handler|auth\/client["']|["']\.\/client["']/;
    expect(SITE.filter((file) => named.test(readFileSync(file, "utf8")))).toEqual([]);
  });

  it("is the only file git tracks in its folder", () => {
    expect(SITE.filter((file) => file.startsWith("src/app/api/auth/"))).toEqual([ROUTE]);
  });
});

describe("the library inside the server", () => {
  let result: SpawnSyncReturns<string>;
  let library: { functions: string[]; paths: string[] } = { functions: [], paths: [] };

  beforeAll(() => {
    result = run(LIBRARY);
    if (result.status === 0) library = JSON.parse(result.stdout.trim().split("\n").pop() ?? "{}");
  }, 2 * LIMIT_MS);

  it("loads with the site's own settings and opens no connection", () => {
    expect(result.error).toBeUndefined();
    expect(result).toMatchObject({ status: 0, signal: null });
  });

  it("still offers the four functions the site calls", () => {
    expect(USED.filter((name) => !library.functions.includes(name))).toEqual([]);
  });

  it("has the public paths asked above and no other", () => {
    expect(library.paths).toEqual(PATHS);
  });

  it("is refused any connection by the test", () => {
    expect(run(`${GUARD}\nfetch("http://127.0.0.1:2");`)).toMatchObject({
      status: 86,
      signal: null,
    });
  });
});
