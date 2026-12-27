import { spawnSync, type SpawnSyncReturns } from "node:child_process";

type Row = [name: string, at: string, sent: string, status: number, body: unknown];

const LIMIT_MS = 30_000;
const ADA = "ada@firm.invalid";
const BEA = "bea@firm.invalid";
const EVE = "eve@firm.invalid";
const DOT = ".dot@firm.invalid";
const LONG = `${"a".repeat(5000)}@firm.invalid`;
const MOST = `${"a".repeat(241)}@firm.invalid`;
const OVER = `a${MOST}`;
const SENT = { ok: true };
const NO_MATCH = { message: "That code doesn't match. Try again." };
const NO_CODE = { message: "Enter the 6-digit code." };
const NO_ADDRESS = { message: "Enter a valid email address." };
const WRONG_FIELD = { ...NO_ADDRESS, field: "email" };
const NOT_SENT = { message: "Could not send code." };
const INVALID_EMAIL = { message: "Invalid email", code: "INVALID_EMAIL" };
const GUARD = `require("node:net").Socket.prototype.connect = function () {
  console.log("the test refused a connection");
  process.exit(86);
};`;
const VISIT = `${GUARD}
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
const stand = (request, exports) => {
  const file = require.resolve(request);
  require.cache[file] = Object.assign(new Module(file), { exports, loaded: true });
};
const store = { user: [], session: [], account: [], verification: [] };
const profiles = {};
const jar = new Map();
const kept = {};
let current = new Headers();
let code = "";
stand("better-auth/adapters/prisma", {
  prismaAdapter: () => require("better-auth/adapters/memory").memoryAdapter(store),
});
stand(resolve("src/lib/auth/email.ts"), { sendOtpEmail: async (to, otp) => void (code = otp) });
stand("next/headers", {
  headers: async () => current,
  cookies: async () => ({
    set: (name, value) => (value ? jar.set(name, value) : jar.delete(name)),
  }),
});
let noted = [];
let origin = "";
let browser = {};
const page = require("next/headers");
const cookies = page.cookies;
page.cookies = async () => {
  const held = await cookies();
  return {
    set: (name, value, attributes) => {
      noted.push([name, value.length, attributes]);
      held.set(name, value);
    },
  };
};
stand(resolve("src/lib/db.ts"), {
  db: {
    adminWhitelist: {
      findUnique: async ({ where }) =>
        where.email === ${JSON.stringify(DOT)} ? { email: where.email, name: "" } : null,
    },
    user: {
      findUnique: async ({ where }) => {
        const user = store.user.find((row) => row.email === where.email || row.id === where.id);
        return user ? { ...user, recruiterProfile: profiles[user.id] ?? null } : null;
      },
      update: async ({ where, data }) =>
        Object.assign(store.user.find((row) => row.id === where.id), data),
    },
    recruiterProfile: {
      upsert: async ({ where, create }) =>
        (profiles[where.userId] = { decision: "pending", ...create }),
    },
    consentLog: { create: async () => ({}) },
    $transaction: (all) => Promise.all(all),
  },
});
(async () => {
  const answers = [];
  for (const [at, sent] of JSON.parse(readFileSync(0, "utf8"))) {
    const text = sent
      .replace("<code>", code)
      .replace("<wrong>", code === "000000" ? "111111" : "000000");
    current = new Headers({
      cookie: [...jar].map(([name, value]) => name + "=" + encodeURIComponent(value)).join("; "),
    });
    if (origin) current.set("origin", origin);
    for (const [name, value] of Object.entries(browser)) current.set(name, value);
    if (at === "a visitor with") answers.push([200, (browser = JSON.parse(sent))]);
    if (at === "two days later") {
      for (const row of store.session) row.expiresAt = new Date(Date.now() + 12 * 86400000);
      Object.assign(store.session[0], JSON.parse(sent));
      answers.push([200, null]);
    }
    if (at === "what is kept") {
      const all = JSON.stringify(store);
      const rows = store.session.map(({ ipAddress, userAgent, expiresAt }) => [
        ipAddress,
        userAgent,
        Math.round((expiresAt - Date.now()) / 86400000),
      ]);
      answers.push([200, [rows, Object.values(browser).filter((value) => all.includes(value))]]);
    }
    if (at === "the cookies of the last step") answers.push([200, noted]);
    if (at === "the codes run out") {
      for (const row of store.verification) row.expiresAt = new Date(0);
      answers.push([200, null]);
    }
    if (at.startsWith("from ")) answers.push([200, (origin = sent)]);
    if (at.startsWith("keep ")) kept[sent] = [...jar];
    if (at.startsWith("take ")) {
      jar.clear();
      for (const [name, value] of kept[sent] ?? []) jar.set(name, value);
    }
    if (/^(keep|take) /.test(at)) answers.push([200, null]);
    if (/ /.test(at)) continue;
    noted = [];
    if (at.startsWith("/")) {
      const { GET, POST, DELETE } = require(resolve("src/app", at.slice(1), "route.ts"));
      const request = new Request("http://localhost:3000" + at, {
        method: "POST",
        body: text,
        headers: origin ? { origin, host: "localhost:3000" } : {},
      });
      const answer = await (POST ? POST(request) : (GET ?? DELETE)());
      answers.push([answer.status, await answer.json()]);
    } else {
      const { auth } = require(resolve("src/lib/auth/server.ts"));
      answers.push(
        await auth.api[at]({ ...JSON.parse(text), headers: current }).then(
          (value) => [200, value],
          (error) => [error.statusCode, error.body],
        ),
      );
    }
  }
  console.log(JSON.stringify(answers));
})();`;

const text = (value: unknown): string => JSON.stringify(value);
const proto = (value: unknown): string => text(value).replace("{", '{"__proto__":{"admin":true},');
const person = (email: unknown, otp?: unknown): object => ({
  email,
  otp,
  name: "Ada Made-Up",
  company: "Firm",
  role: "Tester",
  url: "firm.invalid",
  acceptedTerms: true,
  acceptedPrivacy: true,
});
const account = (email: string): object => ({
  account: expect.objectContaining({
    email,
    name: "Ada Made-Up",
    company: "Firm",
    role: "Tester",
    url: "firm.invalid",
    isAdmin: false,
  }),
});
const flow = (
  at: string,
  verified: (email: string) => object,
  refused: [status: number, body: object],
  noAddress: object,
): Row[] => [
  ["a good address", `${at}/start`, text(person(" Ada@Firm.Invalid ")), 200, SENT],
  ["a wrong code", `${at}/verify`, text(person(ADA, "<wrong>")), 401, NO_MATCH],
  ["a number for the code", `${at}/verify`, text(person(ADA, 123456)), 400, NO_CODE],
  ["the good code", `${at}/verify`, text(person(ADA, "<code>")), 200, verified(ADA)],
  ["a key named __proto__", `${at}/start`, proto(person(BEA)), 200, SENT],
  ["the good code and that key", `${at}/verify`, proto(person(BEA, "<code>")), 200, verified(BEA)],
  ["an address of 254 characters", `${at}/start`, text(person(MOST)), 200, SENT],
  ["the good code for it", `${at}/verify`, text(person(MOST, "<code>")), 200, verified(MOST)],
  ["an address of 255 characters", `${at}/start`, text(person(OVER)), 400, noAddress],
  ["the same with a code", `${at}/verify`, text(person(OVER, "<code>")), 400, noAddress],
  ["an address the library refuses", `${at}/start`, text(person(DOT)), ...refused],
  ["a number for the address", `${at}/start`, text(person(5)), 400, noAddress],
];
const SEND = "sendVerificationOTP";
const ENTER = "signInEmailOTP";
const OK = { success: true };
const NO_OTP = { message: "Invalid OTP", code: "INVALID_OTP" };
const TYPES = '"email-verification"|"sign-in"|"forget-password"|"change-email"';
const NO_TYPE = {
  message: `[body.type] Invalid option: expected one of ${TYPES}`,
  code: "VALIDATION_ERROR",
};
const wrong = (field: string, got: string): object => ({
  message: `[body.${field}] Invalid input: expected string, received ${got}`,
  code: "VALIDATION_ERROR",
});
const send = (email: unknown, type: unknown = "sign-in"): string => text({ body: { email, type } });
const enter = (extra: object): string => text({ body: { email: EVE, ...extra } });
const inside = (body: object): string => `{"body":${proto(body)}}`;
const eve = expect.objectContaining({ email: EVE, emailVerified: true });
const ROWS: Row[] = [
  ...flow("/api/recruiter/signup", account, [400, WRONG_FIELD], WRONG_FIELD),
  ...flow("/api/recruiter/signin", account, [500, NOT_SENT], NO_ADDRESS),
  ...flow("/api/executive", () => SENT, [500, NOT_SENT], NO_ADDRESS),
  ...flow("/api/guest", () => SENT, [500, NOT_SENT], NO_ADDRESS),
  ["a signed-in visitor", "/api/recruiter/session", "", 200, account(MOST)],
  ["a signed-in visitor", "/api/recruiter/signout", "", 200, SENT],
  ["a signed-out visitor", "/api/recruiter/session", "", 200, { account: null }],
  ["no cookie", "getSession", "{}", 200, null],
  [
    "no cookie and an odd query",
    "getSession",
    text({ query: { disableCookieCache: "x" } }),
    200,
    null,
  ],
  ["no cookie", "signOut", "{}", 200, OK],
  ["capitals and a plus", SEND, send("E.V+e@Firm.Invalid"), 200, OK],
  ["a very long address", SEND, send(LONG), 200, OK],
  ["a key named __proto__", SEND, inside({ email: BEA, type: "sign-in" }), 200, OK],
  ["not an address", SEND, send("nope"), 400, INVALID_EMAIL],
  ["two at signs", SEND, send("a@@firm.invalid"), 400, INVALID_EMAIL],
  ["a dot first", SEND, send(DOT), 400, INVALID_EMAIL],
  ["a letter outside ASCII", SEND, send("é@firm.invalid"), 400, INVALID_EMAIL],
  ["an empty address", SEND, send(""), 400, INVALID_EMAIL],
  ["a number for the address", SEND, send(5), 400, wrong("email", "number")],
  ["a missing address", SEND, send(undefined), 400, wrong("email", "undefined")],
  ["an unknown type", SEND, send(EVE, "other"), 400, NO_TYPE],
  ["a good address", SEND, send(EVE), 200, OK],
  ["a wrong code", ENTER, enter({ otp: "<wrong>" }), 400, NO_OTP],
  ["a number for the code", ENTER, enter({ otp: 123456 }), 400, wrong("otp", "number")],
  ["a missing code", ENTER, enter({}), 400, wrong("otp", "undefined")],
  ["a number for the name", ENTER, enter({ otp: "000000", name: 5 }), 400, wrong("name", "number")],
  [
    "the good code beside an extra key and __proto__",
    ENTER,
    inside({ email: EVE, otp: "<code>", extra: "x" }),
    200,
    { token: expect.any(String), user: eve },
  ],
  [
    "the cookie of that visitor",
    "getSession",
    "{}",
    200,
    { session: expect.any(Object), user: eve },
  ],
  ["the cookie of that visitor", "signOut", "{}", 200, OK],
  ["no cookie after signing out", "getSession", "{}", 200, null],
];
const cookie = (name: string, length: number, maxAge: number): unknown[] => [
  `better-auth.${name}`,
  length,
  { httpOnly: true, maxAge, path: "/", sameSite: "lax" },
];
const HERE = "http://localhost:3000";
const SET = [cookie("session_token", 77, 1_209_600)];
const AWAY = { message: "Sign in required." };
const KEEP = "keep the cookies as";
const TAKE = "take the cookies of";
const GONE = ["session_token", "session_data", "dont_remember"].map((name) => cookie(name, 0, 0));
const row = (name: string, at: string, otp: string, status: number, body: object): Row => {
  return [name, `${at}/verify`, text(person(ADA, otp)), status, body];
};
const tries = (at: string, wrong: number, status: number, body: object): Row[] => [
  ["a new code", `${at}/start`, text(person(ADA)), 200, SENT],
  ...Array<Row>(wrong).fill(row("a wrong code", at, "<wrong>", 401, NO_MATCH)),
  row(`the good code after ${wrong} wrong ones`, at, "<code>", status, body),
];
const used = (at: string, verified: object): Row[] => [
  ...tries(at, 0, 200, verified),
  row("the same code a second time", at, "<code>", 401, NO_MATCH),
];
const late = (at: string): Row[] => [
  ["a new code", `${at}/start`, text(person(ADA)), 200, SENT],
  ["the time of the codes", "the codes run out", "", 200, null],
  row("the good code too late", at, "<code>", 401, NO_MATCH),
];
ROWS.push(
  ...used("/api/recruiter/signup", account(ADA)),
  ...used("/api/recruiter/signin", account(ADA)),
  ...used("/api/executive", SENT),
  ...used("/api/guest", SENT),
  ...["/api/recruiter/signin", "/api/executive"].flatMap((at) => [
    ...tries(at, 5, 401, NO_MATCH),
    ...tries(at, 4, 200, at.endsWith("in") ? account(ADA) : SENT),
    ...late(at),
  ]),
  ["the site's own origin", "from the site", HERE, 200, HERE],
  ...tries("/api/recruiter/signin", 0, 200, account(ADA)),
  ["what the library set", "the cookies of the last step", "", 200, SET],
  ["a signed-in visitor", "/api/recruiter/signout", "", 200, SENT],
  ["what the library took away", "the cookies of the last step", "", 200, GONE],
  ...tries("/api/recruiter/signin", 0, 200, account(ADA)),
  ["one browser, signed in", KEEP, "one", 200, null],
  ["another browser, with no cookie", TAKE, "nobody", 200, null],
  ...tries("/api/recruiter/signin", 0, 200, account(ADA)),
  ["the other browser, signed in", KEEP, "other", 200, null],
  ["the first browser again", TAKE, "one", 200, null],
  ["a signed-in visitor", "/api/recruiter/signout", "", 200, SENT],
  ["the first browser's cookies from before", TAKE, "one", 200, null],
  ["cookies kept from before signing out", "/api/recruiter/session", "", 200, { account: null }],
  ["cookies kept from before signing out", "/api/recruiter/data", "", 401, AWAY],
  ["cookies kept from before signing out", "/api/recruiter/account", "", 401, AWAY],
  ["the other browser's cookies", TAKE, "other", 200, null],
  ["the other browser, still signed in", "/api/recruiter/session", "", 200, account(ADA)],
);

const visit = (script: string, steps: unknown, setting = {}): SpawnSyncReturns<string> =>
  spawnSync(process.execPath, ["-e", script], {
    input: JSON.stringify(steps),
    env: { NODE_ENV: "test", PATH: process.env.PATH, ...setting },
    encoding: "utf8",
    timeout: LIMIT_MS,
    killSignal: "SIGKILL",
  });

describe("the sign-in library as the site calls it, in one visit and in this order", () => {
  let result: SpawnSyncReturns<string>;
  let answers: unknown[] = [];

  beforeAll(() => {
    result = visit(
      VISIT,
      ROWS.map(([, at, sent]) => [at, sent]),
    );
    if (result.status === 0) answers = JSON.parse(result.stdout.trim().split("\n").pop() ?? "[]");
  }, 2 * LIMIT_MS);

  it("ends by itself, opens no connection and answers every step", () => {
    expect(result.error).toBeUndefined();
    expect(result).toMatchObject({ status: 0, signal: null });
    expect(answers).toHaveLength(ROWS.length);
  });

  it.each(
    ROWS.map(([name, at, , ...answer], index) => ({ title: `${name} at ${at}`, index, answer })),
  )("$title", ({ index, answer }) => {
    expect(answers[index]).toEqual(answer);
  });

  it("is refused any connection by the test", () => {
    expect(visit(`${GUARD}\nfetch("http://127.0.0.1:2");`, [])).toMatchObject({
      status: 86,
      signal: null,
    });
  });
});

const FROM = { "x-forwarded-for": "203.0.113.9", "user-agent": "a made-up browser" };
const OLDER = { ipAddress: "198.51.100.7", userAgent: "an older browser" };
const KEPT: Row[] = [
  ["a browser of its own", "a visitor with", text(FROM), 200, FROM],
  ...tries("/api/recruiter/signup", 0, 200, account(ADA)),
  ["the first sign-in", KEEP, "first", 200, null],
  ...tries("/api/recruiter/signin", 0, 200, account(ADA)),
  ...tries("/api/executive", 0, 200, SENT),
  ...tries("/api/guest", 0, 200, SENT),
  ["four sign-ins", "what is kept", "", 200, [Array(4).fill([null, null, 14]), []]],
  ["the first one an older one", "two days later", text(OLDER), 200, null],
  ["the last sign-in, renewed", "/api/recruiter/session", "", 200, account(ADA)],
  ["the first one again", TAKE, "first", 200, null],
  ["the first sign-in, renewed", "/api/recruiter/session", "", 200, account(ADA)],
  [
    "the four sign-ins, two of them renewed",
    "what is kept",
    "",
    200,
    [
      [
        [...Object.values(OLDER), 14],
        [null, null, 12],
        [null, null, 12],
        [null, null, 14],
      ],
      [],
    ],
  ],
];

describe("what a sign-in keeps of the visitor's address and browser", () => {
  let answers: unknown[] = [];

  beforeAll(() => {
    const { status, stdout } = visit(
      VISIT,
      KEPT.map(([, at, sent]) => [at, sent]),
    );
    if (status === 0) answers = JSON.parse(stdout.trim().split("\n").pop() ?? "[]");
  }, 2 * LIMIT_MS);

  it.each(
    KEPT.map(([name, at, , ...answer], index) => ({ title: `${name} at ${at}`, index, answer })),
  )("$title", ({ index, answer }) => {
    expect(answers[index]).toEqual(answer);
  });
});

const CODE_MAIL = `stand(resolve("src/lib/auth/email.ts"), { sendOtpEmail: async (to, otp) => void (code = otp) });`;
const NO_MAIL = `let mails = 0;
stand("resend", {
  Resend: class {
    emails = {
      send: async (mail) => {
        const said = "could not deliver to " + mail.to + ": " + mail.text;
        noted.push((code = /[0-9]{6}/.exec(mail.text)[0]));
        if ((mails += 1) === 1) return { data: { id: "mail_1" }, error: null };
        if (mails % 2) throw new Error(said);
        return { data: null, error: { message: said } };
      },
    };
  },
});
stand(resolve("src/lib/rate-limit.ts"), { rateLimit: async () => true, clientIp: () => "1.2.3.4" });`;
const LIVE = {
  NODE_ENV: "production",
  RESEND_API_KEY: "re_made_up_for_this_test",
  BETTER_AUTH_SECRET: "a made-up secret of this test, never used anywhere",
};
const A_CODE = [expect.stringMatching(/^[0-9]{6}$/)];
const UNSENT: Row[] = [
  ["a good address", "/api/recruiter/signup/start", text(person(ADA)), 200, SENT],
  ["the code of that mail", "the cookies of the last step", "", 200, A_CODE],
  ["the good code", "/api/recruiter/signup/verify", text(person(ADA, "<code>")), 200, account(ADA)],
  ...["/api/recruiter/signup", "/api/recruiter/signin", "/api/executive", "/api/guest"].flatMap(
    (at) =>
      ["refuses the mail", "cannot be reached"].flatMap((way): Row[] => [
        [`a mail service that ${way}`, `${at}/start`, text(person(ADA)), 200, SENT],
        ["the code of that mail", "the cookies of the last step", "", 200, A_CODE],
      ]),
  ),
];

describe("the four code addresses when the mail is not sent, on the live setting", () => {
  let result: SpawnSyncReturns<string>;
  let answers: [number, unknown][] = [];
  let lines: string[] = [];

  beforeAll(() => {
    result = visit(
      VISIT.replace(CODE_MAIL, NO_MAIL),
      UNSENT.map(([, at, sent]) => [at, sent]),
      LIVE,
    );
    const said = result.stdout.trim().split("\n");
    if (result.status === 0) answers = JSON.parse(said.pop() ?? "[]");
    lines = [...said, ...result.stderr.split("\n")];
  }, 2 * LIMIT_MS);

  it("ends by itself, opens no connection and answers every step", () => {
    expect(VISIT).toContain(CODE_MAIL);
    expect(result.error).toBeUndefined();
    expect(result).toMatchObject({ status: 0, signal: null });
    expect(answers).toHaveLength(UNSENT.length);
  });

  it.each(
    UNSENT.map(([name, at, , ...answer], index) => ({ title: `${name} at ${at}`, index, answer })),
  )("$title", ({ index, answer }) => {
    expect(answers[index]).toEqual(answer);
  });

  it("writes that a task failed, and nothing of the person or of the mail", () => {
    const codes = answers.flatMap(([, body]) => (Array.isArray(body) ? body : []));
    expect(codes).toHaveLength(9);
    for (const held of [ADA, "Ada Made-Up", "could not deliver", ...codes])
      expect(lines.join("\n")).not.toContain(held);
    const failed = lines.filter((line) => line.includes("Failed to run background task"));
    expect(failed).toHaveLength(8);
    for (const line of failed) expect(line).toContain("Mail not sent (sign-in code): no answer");
  });
});
