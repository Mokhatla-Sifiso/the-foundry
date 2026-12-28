import { GET } from "@/app/api/recruiter/data/route";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";

type Row = Record<string, unknown>;
type Asked = { where?: Row; select?: Row; omit?: Row; orderBy?: Row };

jest.mock("next/headers", () => ({ headers: async () => new Headers() }));
jest.mock("@/lib/auth/server", () => ({ auth: { api: { getSession: jest.fn() } } }));
jest.mock("@/lib/db", () => ({
  db: {
    user: { findUnique: jest.fn() },
    accessRequest: { findMany: jest.fn() },
    adminWhitelist: { findUnique: async () => null },
  },
}));

const EMAIL = "ada@firm.invalid";
const OLD = { ipAddress: "203.0.113.9", userAgent: "a made-up browser" };
const day = (on: string | null): Date | null => (on ? new Date(`${on}T10:00:00Z`) : null);
const ROWS: Row[] = [
  ["r3", "eve@firm.invalid", "repo", "site", "Another message", "rejected", "2026-12-04", null],
  ["r2", EMAIL, "demo", "Monday at ten", null, "pending", "2026-12-03", null],
  ["r1", EMAIL, "resource", "cv", "A made-up message", "approved", "2026-12-01", "2026-12-02"],
].map(([id, email, kind, asked, message, status, sent, decided]) => ({
  ...{ id, email, name: "Ada Made-Up", kind, detail: { asked }, message, status },
  ...{ tier: kind === "resource" ? "guest" : "executive", reviewToken: `made-up-code-${id}` },
  ...(id === "r1" ? OLD : { ipAddress: null, userAgent: null }),
  ...{ createdAt: day(sent), decidedAt: day(decided), expiresAt: null, later: "a later column" },
}));
const ANSWER = { action: "accept_terms", payload: { version: "v1" }, policyVer: "v5", ...OLD };
const LOG = { id: "c1", userId: "u1", clientId: null, ...ANSWER, createdAt: day("2026-11-30") };
const HELD: Record<string, Row[]> = { consentLogs: [LOG], sessions: [] };
const pick = (row: Row, { select, omit = {} }: Asked): Row =>
  Object.fromEntries(Object.entries(row).filter(([key]) => (select ? select[key] : !omit[key])));
const person = async (asked: {
  where?: Row;
  include?: Record<string, Asked>;
}): Promise<Row | null> => (asked.where?.id === "u1" ? account(asked.include) : null);
const account = (include: Record<string, Asked> = {}): Row => ({
  ...{ id: "u1", email: EMAIL, name: "Ada Made-Up" },
  ...Object.fromEntries(
    Object.keys(include).map((key) => [
      key,
      (HELD[key] ?? []).map((row) => pick(row, include[key])),
    ]),
  ),
});
const table = async (asked: Asked = {}): Promise<Row[]> =>
  ROWS.filter((row) =>
    Object.entries(asked.where ?? {}).every(([key, value]) => row[key] === value),
  )
    .sort((a, b) =>
      asked.orderBy?.createdAt === "asc" ? Number(a.createdAt) - Number(b.createdAt) : 0,
    )
    .map((row) => pick(row, asked));
const SENT = [ROWS[2], ROWS[1]].map((row) => pick(row, { omit: { reviewToken: true } }));
const who = auth.api.getSession as unknown as jest.Mock;
const read = db.user.findUnique as unknown as jest.Mock;
const requests = db.accessRequest.findMany as unknown as jest.Mock;
const file = async (): Promise<Row> => JSON.parse(await (await GET()).text());

describe("GET /api/recruiter/data", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    who.mockResolvedValue({ user: { id: "u1", email: EMAIL, name: "Ada Made-Up" } });
    read.mockImplementation(person);
    requests.mockImplementation(table);
  });

  it("gives the requests for access sent with the account's email, whole and oldest first", async () => {
    const body = await file();
    expect(body.accessRequests).toEqual(JSON.parse(JSON.stringify(SENT)));
    expect(Object.keys(body)).toEqual(
      expect.arrayContaining(["identity", "consent", "profile", "sessions", "policyVersions"]),
    );
  });

  it("gives an empty list when no request was sent", async () => {
    requests.mockResolvedValueOnce([]);
    expect((await file()).accessRequests).toEqual([]);
  });

  it("gives each consent record of the account with all that the record holds", async () => {
    expect((await file()).consent).toMatchObject({
      log: [{ ...ANSWER, createdAt: "2026-11-30T10:00:00.000Z" }],
    });
  });

  it("holds no request of another email, and no code for an answer", async () => {
    const text = await (await GET()).text();
    for (const absent of ["Another message", "2026-12-04", "made-up-code", "reviewToken"])
      expect(text).not.toContain(absent);
  });

  it.each([
    ["a visitor who is not signed in", null],
    ["a session without an id", { user: { email: EMAIL } }],
    ["a session without an email", { user: { id: "u1" } }],
    ["a session with an empty email", { user: { id: "u1", email: "" } }],
  ])("reads nothing for %s", async (_who, session) => {
    who.mockResolvedValue(session);
    const response = await GET();
    expect([response.status, await response.json()]).toEqual([
      401,
      { message: "Sign in required." },
    ]);
    for (const one of [read, requests]) expect(one).not.toHaveBeenCalled();
  });
});
