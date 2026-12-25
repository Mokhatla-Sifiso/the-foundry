import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { PRODUCTION_SITE_URL } from "@/lib/site-url";
import nextConfig from "../../../next.config";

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
const FILE = "/_next/static/media/onest-latin.p.2sla2yow9-9p_.woff2";
const FONT = `<${FILE}>; rel=preload; as="font"; crossorigin=""; nonce="n"; type="font/woff2"`;
const TAG = `<link rel="preload" as="font" type="font/woff2" crossorigin="" href="${FILE}"/>`;
const GATE = '<form action="/api/site-access" method="post"><button>Enter</button></form>';
const FOUR = ["GET /", "GET /api/version", "GET /legal/privacy", "GET /privacy"];
const TRIES = ["Try 1 of 3:", "Try 2 of 3:", "Try 3 of 3:"];

const page = (head: string, body: string): string =>
  `<html><head><link rel="preload" as="script" fetchPriority="low" nonce="n" href="/main.js"/>${head}</head><body>${body}${WORDS}</body></html>`;
const lines = (output: string, start: string): string[] =>
  output.split("\n").filter((line) => line.startsWith(start));
const version = (commit: string): Answer => ({
  headers: NINE,
  body: JSON.stringify({ status: "ok", commit }),
});
const sound = (): Site => ({
  "/api/version": [version(COMMIT)],
  "/": [{ headers: { ...PAGE, Link: `${STYLE}, ${FONT}` }, body: page("", GATE) }],
  "/privacy": [{ headers: { ...PAGE, Link: STYLE }, body: page(TAG, GATE) }],
  "/legal/privacy": [{ headers: { ...PAGE, Link: FONT }, body: page("", "") }],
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
  it("carries the address of the live site", () => {
    expect(readFileSync(SCRIPT, "utf8")).toContain(PRODUCTION_SITE_URL);
  });

  it("names the same headers as the site's settings", async () => {
    const rules = (await nextConfig.headers?.()) ?? [];
    const named = rules.flatMap((rule) => rule.headers.map((header) => header.key));
    expect(named.sort()).toEqual(Object.keys(NINE).sort());
  });

  it("passes on a sound site, with one GET for each address and no cookie", async () => {
    const { passed, output } = await smoke(sound());
    expect([passed, lines(output, "FAILED ")]).toEqual([true, []]);
    expect([...seen].sort()).toEqual(FOUR);
  });

  it.each([
    ["is missing", null],
    ["has 39 characters", COMMIT.slice(1)],
    ["has 41 characters", `${COMMIT}0`],
    ["is in capitals", COMMIT.toUpperCase()],
  ])("refuses to start, and asks nothing, when the expected commit %s", async (_, commit) => {
    const { passed, output } = await smoke(sound(), commit);
    expect([passed, opened, lines(output, "Try ")]).toEqual([false, 0, []]);
  });

  it.each([
    ["that names this machine", (): string => home.replace("127.0.0.1", "localhost")],
    ["over https", (): string => home.replace("http:", "https:")],
    ["behind a look-alike start", (): string => `${home}@localhost:${new URL(home).port}`],
    ["with a longer name that starts alike", (): string => home.replace(".1:", ".1.invalid:")],
    ["with a path", (): string => `${home}/api/version`],
    ["with a slash at the end", (): string => `${home}/`],
    ["without a port", (): string => "http://127.0.0.1"],
    ["that is empty", (): string => ""],
  ])("refuses to start, and asks nothing, for an address %s", async (_, address) => {
    const { passed, output } = await smoke(sound(), COMMIT, address());
    expect([passed, opened, lines(output, "Try ")]).toEqual([false, 0, []]);
  });

  it.each([
    ["passes when the deployment settles at the third try, without waiting", true, [COMMIT]],
    [
      "fails when the commit is another at the third try, and never asks a fourth time",
      false,
      [OTHER, COMMIT],
    ],
  ])("%s", async (_, passes, last) => {
    const answers = [OTHER, OTHER, ...last].map(version);
    const { passed, output } = await smoke({ ...sound(), "/api/version": answers });
    expect(passed).toBe(passes);
    expect(lines(output, "Try ").map((line) => line.slice(0, 11))).toEqual(TRIES);
    expect([...seen].sort()).toEqual([...FOUR, "GET /api/version", "GET /api/version"].sort());
  });

  it.each<[string, Answer]>([
    ["is unknown", version("unknown")],
    ["has 39 characters", version(OTHER.slice(1))],
    [
      "comes with a status that is not ok",
      { headers: NINE, body: JSON.stringify({ status: "error", commit: OTHER }) },
    ],
    ["is not JSON", { headers: NINE, body: OTHER }],
    ["comes with status 500", { ...version(COMMIT), status: 500 }],
    ["comes with status 404", { status: 404, headers: NINE }],
    ["is moved elsewhere", { status: 302, headers: { ...NINE, Location: "/api/version-moved" } }],
    ["never comes", { cut: true }],
  ])(
    "fails without a second try, and still asks each page once, when the commit %s",
    async (_, answer) => {
      const use = {
        ...sound(),
        "/api/version": [answer, version(COMMIT)],
        "/api/version-moved": [version(COMMIT)],
      };
      await expect(smoke(use)).resolves.toMatchObject({ passed: false });
      expect([...seen].sort()).toEqual(FOUR);
    },
  );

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
    ["/legal/privacy shows the gate", "/legal/privacy", say("", GATE)],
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
    ["/legal/privacy asks for the font in a header and in a tag", "/legal/privacy", say(TAG, "")],
    ["/privacy asks for the font in two tags", "/privacy", say(TAG + TAG, GATE)],
    [
      "/ asks early for another font",
      "/",
      set("Link", FONT.replace("onest-latin.p", "onest-latin-ext")),
    ],
  ])(
    "fails with one FAILED line, after asking every address once, when %s",
    async (_, where, change) => {
      const use = sound();
      use[where] = (use[where] ?? []).map(change);
      const { passed, output } = await smoke(use);
      expect([passed, lines(output, "FAILED ")]).toEqual([false, [expect.any(String)]]);
      expect([...seen].sort()).toEqual(FOUR);
    },
  );
});
