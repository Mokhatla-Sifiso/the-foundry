import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

type Answer = { status?: number; headers?: Record<string, string>; body?: string; cut?: true };
type Site = Record<string, Answer[]>;
type Change = (answer: Answer) => Answer;

const SCRIPT = ".github/scripts/smoke.mjs";
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const OTHER = "89abcdef0123456789abcdef0123456789abcdef";
const GUARD = path.join(mkdtempSync(path.join(tmpdir(), "smoke-")), "only-this-machine.cjs");
const REFUSED = "the test refused a connection to";
const WORDS = "words of the page that must never be printed";
const NINE: Record<string, string> = {
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-XSS-Protection": "0",
  "X-DNS-Prefetch-Control": "off",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Permissions-Policy": "camera=()",
};
const PAGE = { ...NINE, "Content-Security-Policy": "default-src 'self'" };
const STYLE = '</_next/static/css/site.css>; rel=preload; as="style"';
const FONT = '</_next/static/media/onest-latin.p.woff2>; rel=preload; as="font"; type="font/woff2"';
const TAG = '<link rel="preload" href="/_next/static/media/onest-latin.p.woff2" as="font" />';
const GATE = '<form method="post" action="/api/site-access"><button>Enter</button></form>';
const FOUR = ["GET /", "GET /api/version", "GET /legal/privacy", "GET /privacy"];

const page = (head: string, body: string): string =>
  `<html><head><link rel="preload" href="/mark.png" as="image" />${head}</head><body>${body}${WORDS}</body></html>`;
const version = (commit: string): Answer => ({
  headers: NINE,
  body: JSON.stringify({ status: "ok", commit }),
});
const sound = (): Site => ({
  "/api/version": [version(COMMIT)],
  "/": [{ headers: { ...PAGE, Link: `${STYLE}, ${FONT}` }, body: page("", GATE) }],
  "/privacy": [{ headers: { ...PAGE, Link: STYLE }, body: page(TAG, GATE) }],
  "/legal/privacy": [{ headers: PAGE, body: page(TAG, "") }],
});
const set =
  (name: string, value?: string): Change =>
  ({ headers = {}, ...answer }) => {
    const kept = Object.entries(headers).filter(([key]) => key !== name);
    return {
      ...answer,
      headers: Object.fromEntries(value === undefined ? kept : [...kept, [name, value]]),
    };
  };
const say =
  (head: string, body: string): Change =>
  (answer) => ({ ...answer, body: page(head, body) });

let site: Site = {};
let seen: string[] = [];
let home = "";
let opened = 0;
const server = createServer((request, response) => {
  seen.push(`${request.method} ${request.url}${request.headers.cookie ? " with a cookie" : ""}`);
  const answers = site[request.url ?? ""] ?? [{ status: 404 }];
  const answer = answers.length > 1 ? answers.shift() : answers[0];
  if (!answer || answer.cut) request.socket.destroy();
  else response.writeHead(answer.status ?? 200, answer.headers).end(answer.body ?? "");
});

async function smoke(
  use: Site,
  commit: string | null = COMMIT,
  address = home,
): Promise<{ passed: boolean; output: string }> {
  site = use;
  seen = [];
  opened = 0;
  readFileSync(SCRIPT);
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "test",
    PATH: process.env.PATH,
    NODE_OPTIONS: `--require ${GUARD}`,
    ...(commit === null ? {} : { EXPECTED_COMMIT: commit }),
  };
  const result = await new Promise<{ passed: boolean; output: string }>((resolve, reject) => {
    execFile(
      process.execPath,
      [SCRIPT, "--address", address],
      { env, timeout: 20_000, killSignal: "SIGKILL" },
      (error, stdout, stderr) => {
        if (error?.killed) reject(new Error(`stopped after 20 seconds\n${stdout}\n${stderr}`));
        else resolve({ passed: error === null, output: `${stdout}\n${stderr}` });
      },
    );
  });
  expect(result.output).not.toContain(REFUSED);
  expect(result.output).not.toContain(WORDS);
  return result;
}

jest.setTimeout(30_000);

beforeAll(async () => {
  writeFileSync(
    GUARD,
    `const net = require("node:net");
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const host = typeof first === "object" && first !== null ? first.host : args[1];
  if (host === "127.0.0.1") return connect.apply(this, args);
  process.stderr.write("${REFUSED} " + host + "\\n");
  process.exit(86);
};
`,
  );
  server.on("connection", () => (opened += 1));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  home = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

describe("smoke test after a deployment", () => {
  it("passes on a sound site, with one GET for each address and no cookie", async () => {
    await expect(smoke(sound())).resolves.toMatchObject({ passed: true });
    expect([...seen].sort()).toEqual(FOUR);
  });

  it.each([
    ["is missing", null],
    ["has 39 characters", COMMIT.slice(1)],
    ["has 41 characters", `${COMMIT}0`],
    ["is in capitals", COMMIT.toUpperCase()],
  ])(
    "refuses to start, and opens no connection, when the expected commit %s",
    async (_, commit) => {
      await expect(smoke(sound(), commit)).resolves.toMatchObject({ passed: false });
      expect(opened).toBe(0);
    },
  );

  it.each([
    ["by its name", (): string => home.replace("127.0.0.1", "localhost")],
    ["over https", (): string => home.replace("http:", "https:")],
    ["behind a look-alike start", (): string => `${home}@localhost:${new URL(home).port}`],
    [
      "as a longer name that starts alike",
      (): string => home.replace("127.0.0.1", "127.0.0.1.invalid"),
    ],
  ])(
    "refuses another address, also this machine %s, and opens no connection",
    async (_, address) => {
      await expect(smoke(sound(), COMMIT, address())).resolves.toMatchObject({ passed: false });
      expect(opened).toBe(0);
    },
  );

  it("passes when the deployment settles at the third try, without waiting", async () => {
    const late = { ...sound(), "/api/version": [version(OTHER), version(OTHER), version(COMMIT)] };
    await expect(smoke(late)).resolves.toMatchObject({ passed: true });
    expect(seen.filter((line) => line === "GET /api/version")).toHaveLength(3);
  });

  it("fails when the commit is still another at the third try, and never asks a fourth time", async () => {
    const never = [version(OTHER), version(OTHER), version(OTHER), version(COMMIT)];
    await expect(smoke({ ...sound(), "/api/version": never })).resolves.toMatchObject({
      passed: false,
    });
    expect(seen.filter((line) => line.includes("/api/version"))).toEqual(
      Array(3).fill("GET /api/version"),
    );
  });

  it.each<[string, Answer]>([
    ["is unknown", version("unknown")],
    ["comes with status 500", { ...version(COMMIT), status: 500 }],
    ["comes with status 404", { status: 404, headers: NINE }],
    ["is moved elsewhere", { status: 302, headers: { ...NINE, Location: "/api/version-moved" } }],
    ["never comes", { cut: true }],
  ])("fails without a second try when the commit %s", async (_, answer) => {
    const use = {
      ...sound(),
      "/api/version": [answer, version(COMMIT)],
      "/api/version-moved": [version(COMMIT)],
    };
    await expect(smoke(use)).resolves.toMatchObject({ passed: false });
    expect(seen.filter((line) => line.includes("/api/version"))).toEqual(["GET /api/version"]);
  });

  it.each<[string, string, Change]>([
    ["/ answers 500", "/", (answer) => ({ ...answer, status: 500 })],
    ["/privacy answers 404", "/privacy", (answer) => ({ ...answer, status: 404 })],
    [
      "/legal/privacy sends the reader on to /",
      "/legal/privacy",
      (answer) => set("Location", "/")({ ...answer, status: 302 }),
    ],
    ["/privacy cannot be reached", "/privacy", () => ({ cut: true })],
    ["/ does not show the gate", "/", say("", "")],
    ["/privacy does not show the gate", "/privacy", say(TAG, "")],
    ["/legal/privacy shows the gate", "/legal/privacy", say(TAG, GATE)],
    ["/ has no content policy", "/", set("Content-Security-Policy")],
    [
      "/legal/privacy has an empty content policy",
      "/legal/privacy",
      set("Content-Security-Policy", ""),
    ],
    ...Object.keys(NINE).map((name): [string, string, Change] => [
      `/privacy lacks ${name}`,
      "/privacy",
      set(name),
    ]),
    ["/ has an empty X-Frame-Options", "/", set("X-Frame-Options", "")],
    ["/api/version lacks X-Content-Type-Options", "/api/version", set("X-Content-Type-Options")],
    ["/ asks for no font early", "/", set("Link", STYLE)],
    [
      "/privacy asks for the font in a header and in a tag",
      "/privacy",
      set("Link", `${STYLE}, ${FONT}`),
    ],
    ["/legal/privacy asks for the font in two tags", "/legal/privacy", say(TAG + TAG, "")],
    [
      "/ asks early for another font",
      "/",
      set("Link", FONT.replace("onest-latin.p", "inter-latin")),
    ],
  ])("fails, after asking every address once, when %s", async (_, where, change) => {
    const use = sound();
    use[where] = (use[where] ?? []).map(change);
    await expect(smoke(use)).resolves.toMatchObject({ passed: false });
    expect([...seen].sort()).toEqual(FOUR);
  });
});
