import { DELETE } from "@/app/api/recruiter/account/route";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";

type Row = Record<string, string>;
type Asked = { where: Record<string, unknown> };
type Step = { run: () => void; then: (ok: (value: unknown) => void) => void };
type Table = "user" | "accessRequest" | "verification";

let mockSent = new Headers();
jest.mock("next/headers", () => ({ headers: jest.fn(async () => mockSent) }));
jest.mock("@/lib/auth/server", () => ({
  auth: { api: { getSession: jest.fn(), signOut: jest.fn() } },
}));
jest.mock("@/lib/db", () => ({
  db: { $transaction: jest.fn(), user: {}, accessRequest: {}, verification: {} },
}));

const WHO = { id: "u1", email: "ada@firm.invalid" };
const BEA = { id: "u2", email: "not-ada@firm.invalid" };
const EVE = { id: "u3", email: "Eve@Firm.Invalid" };
const BOSS = { id: "u4", email: "boss@firm.invalid" };
const NOT_HERE =
  "Admin accounts can't be deleted from here. Remove the email from the admin whitelist first.";
const SITE = "https://mzwakhe.dev";
const NOT_OURS = "Requests must come from this site.";
const AWAY = "Sign in required.";
const DONE = [200, { ok: true }];
const NOTHING = "That didn't work, so nothing was deleted. Please try again.";
const UNKNOWN =
  "I can't tell whether your account was deleted. Wait a minute, then reload this page. If your account still shows, try again. If you're asked to sign in, it was most likely deleted. To be sure, write to the address in the Privacy Policy. Requesting access again would make a new account.";
const TABLES: Table[] = ["user", "accessRequest", "verification"];
const CODES = ["ada@", "not-ada@", "eve@", "a_a@", "%@"].map((name) => `${name}firm.invalid`);
const ROWS: Record<Table, Row[]> = {
  user: [WHO, BEA, EVE, BOSS],
  accessRequest: [WHO, WHO, BEA].map(({ email }, at) => ({ id: `r${at + 1}`, email })),
  verification: [...CODES, `${WHO.email}.example`].map((email, at) => ({
    id: `c${at + 1}`,
    identifier: `sign-in-otp-${email}`,
  })),
};
const ALL = ["u1 u2 u3 u4", "r1 r2 r3", "c1 c2 c3 c4 c5 c6"];
const LEFT = ["u2 u3 u4", "r3", "c2 c3 c4 c5 c6"];
let store = ROWS;
let asked: string[] = [];
const kept = (): string[] => TABLES.map((table) => store[table].map(({ id }) => id).join(" "));
const drop = (...ids: string[]): void => {
  for (const table of TABLES)
    store = { ...store, [table]: store[table].filter(({ id }) => !ids.includes(id)) };
};
const matches = (row: Row, { where }: Asked): boolean =>
  Object.entries(where).every(([key, value]) => value === undefined || row[key] === value);
const breaks = jest.fn();
const looks = jest.fn();
const stand = (table: Table): object => {
  const take = (sent: Asked, least: number): Step => {
    const run = (): void => {
      asked.push(table);
      breaks(table);
      const gone = store[table].filter((row) => matches(row, sent)).map(({ id }) => id);
      if (gone.length < least) throw new Error("no such row");
      drop(...gone);
    };
    return { run, then: (ok) => ok(run()) };
  };
  const find = async (sent: Asked): Promise<Row[]> => {
    asked.push(table);
    looks();
    return store[table].filter((row) => matches(row, sent));
  };
  return {
    deleteMany: (sent: Asked) => take(sent, 0),
    delete: (sent: Asked) => take(sent, 1),
    count: async (sent: Asked) => (await find(sent)).length,
    findFirst: async (sent: Asked) => (await find(sent))[0] ?? null,
    findUnique: async (sent: Asked) => (await find(sent))[0] ?? null,
  };
};
const fail = (): never => {
  throw new Error("made-up failure");
};
const run = async (steps: Step[]): Promise<void> => {
  await new Promise(setImmediate);
  const before = store;
  try {
    for (const step of steps) step.run();
  } catch (reason) {
    store = before;
    throw reason;
  }
};
const remove: (request: Request) => Promise<Response> = DELETE;
const send = async (origin?: string, more = {}, query = "", body?: string): Promise<unknown[]> => {
  const headers = { host: "inner.invalid", "x-forwarded-host": "mzwakhe.dev", ...more };
  mockSent = new Headers({ ...headers, ...(origin && { origin }) });
  const sent = { method: "DELETE", headers: mockSent, body };
  const response = await remove(new Request(`${SITE}/api/recruiter/account${query}`, sent));
  return [response.status, await response.json()];
};
const who = auth.api.getSession as unknown as jest.Mock;
const together = db.$transaction as unknown as jest.Mock;
const out = auth.api.signOut as unknown as jest.Mock;
const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
const lines = (): unknown[] => error.mock.calls.map(([line]) => line);
const FAILED = ["[recruiter/account] delete failed"];

describe("DELETE /api/recruiter/account", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    [store, asked] = [ROWS, []];
    for (const table of TABLES) Object.assign(db[table], stand(table));
    const boss = async ({ where }: Asked): Promise<boolean | null> =>
      asked.push("whitelist") > 0 && where.email === BOSS.email ? true : null;
    Object.assign(db, { adminWhitelist: { findUnique: boss } });
    for (const one of [breaks, looks]) one.mockReset();
    who.mockReset().mockResolvedValue({ user: WHO });
    together.mockReset().mockImplementation(run);
    out.mockReset().mockResolvedValue(undefined);
  });

  it("deletes the account, its requests and its waiting code together, then signs out", async () => {
    let early = -1;
    together.mockImplementation(async (steps: Step[]) => {
      await run(steps);
      early = out.mock.calls.length;
    });
    expect(await send(SITE)).toEqual(DONE);
    expect([kept(), together.mock.calls.length]).toEqual([LEFT, 1]);
    expect([early, out.mock.calls.length, lines()]).toEqual([0, 1, []]);
  });

  it("reaches the rows of the person signed in alone, whatever else is sent", async () => {
    const other = { ...BEA, userId: BEA.id };
    const named = { "x-email": BEA.email, "x-user-email": BEA.email, "x-user-id": BEA.id };
    const cookie = `email=${BEA.email}; userId=${BEA.id}; id=${BEA.id}`;
    const headers = { ...named, ...other, cookie, "content-type": "application/json" };
    const query = `?${new URLSearchParams(other)}`;
    expect(await send(SITE, headers, query, JSON.stringify(other))).toEqual(DONE);
    expect(kept()).toEqual(LEFT);
  });

  it("finds the waiting code of an address that is kept with capitals", async () => {
    who.mockResolvedValue({ user: EVE });
    expect(await send()).toEqual(DONE);
    expect(kept()).toEqual(["u1 u2 u4", ALL[1], "c1 c2 c4 c5 c6"]);
  });

  it("answers both of two presses at once that the account is deleted", async () => {
    expect(await Promise.all([send(SITE), send(SITE)])).toEqual([DONE, DONE]);
    expect([kept(), lines()]).toEqual([LEFT, []]);
  });

  it("answers that the account is deleted when only the database's last answer is lost", async () => {
    together.mockImplementation((steps: Step[]) => run(steps).then(fail));
    expect(await send(SITE)).toEqual(DONE);
    expect([kept(), out.mock.calls.length]).toEqual([LEFT, 1]);
  });

  it.each(TABLES)("keeps all, and the person signed in, when the step for %s fails", async (at) => {
    breaks.mockImplementation((table: Table) => (table === at ? fail() : undefined));
    expect(await send()).toEqual([500, { message: NOTHING, state: "standing" }]);
    expect([kept(), out.mock.calls, lines()]).toEqual([ALL, [], FAILED]);
  });

  it("deletes nothing for the id of one person with the email of another", async () => {
    who.mockResolvedValue({ user: { ...WHO, email: BEA.email } });
    expect(await send()).toEqual([500, { message: NOTHING, state: "standing" }]);
    expect(kept()).toEqual(ALL);
  });

  it.each([
    ["a request still stands", () => drop("u1", "c1"), WHO],
    ["a code still stands", () => drop("u1", "r1", "r2"), WHO],
    ["the site cannot look", () => looks.mockImplementation(fail), WHO],
    ["nobody can say who is signed in", fail, null],
  ])("says that it cannot tell when %s", async (_when, before, user) => {
    if (!user) who.mockImplementation(fail);
    together.mockImplementation(async () => {
      before();
      fail();
    });
    expect(await send()).toEqual([500, { message: UNKNOWN, state: "unknown" }]);
    expect([out.mock.calls, lines()]).toEqual([[], FAILED]);
  });

  it("answers that the account is deleted when signing out afterwards fails", async () => {
    out.mockRejectedValue(new Error("made-up failure"));
    expect(await send()).toEqual(DONE);
  });

  it.each([
    ["a visitor who is not signed in", null, 401, AWAY, SITE, []],
    ["a session without an email", { user: { id: "u1" } }, 401, AWAY, SITE, []],
    ["a session without an id", { user: { email: WHO.email } }, 401, AWAY, SITE, []],
    ["an administrator", { user: BOSS }, 403, NOT_HERE, SITE, ["whitelist"]],
    ["another website", { user: WHO }, 403, NOT_OURS, "https://other.example", []],
    ["the origin null", { user: WHO }, 403, NOT_OURS, "null", []],
  ])("deletes nothing for %s", async (_who, session, status, message, origin, seen) => {
    who.mockResolvedValue(session);
    expect(await send(origin)).toEqual([status, { message }]);
    expect(who).toHaveBeenCalledTimes(origin === SITE ? 1 : 0);
    expect([kept(), asked, together.mock.calls, out.mock.calls]).toEqual([ALL, seen, [], []]);
  });

  it.each([undefined, null, "", "  ", 5])("refuses %j for the id or the email", async (value) => {
    const { deleteAccount } = await import("@/lib/auth/delete-account");
    const ask = deleteAccount as (userId: unknown, email: unknown) => Promise<string>;
    expect(await ask(value, WHO.email)).toBe("refused");
    expect(await ask(WHO.id, value)).toBe("refused");
    expect([kept(), asked, together.mock.calls]).toEqual([ALL, [], []]);
  });

  it.each(TABLES)(
    "stands in for a database that takes a missing condition as none: %s",
    async (table) => {
      await (stand(table) as typeof db.user).deleteMany({ where: { id: undefined } });
      expect(kept()[TABLES.indexOf(table)]).toBe("");
    },
  );
});
