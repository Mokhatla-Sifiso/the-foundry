import { getSessionContext } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";

jest.mock("next/headers", () => ({
  headers: jest.fn(async () => new Headers({ "x-real-ip": "203.0.113.5", "user-agent": "jest" })),
}));
jest.mock("@/lib/rate-limit", () => ({
  rateLimit: jest.fn(async () => true),
  clientIp: jest.fn(() => "203.0.113.5"),
}));
jest.mock("@/lib/db", () => {
  const writes = ["findFirst", "create", "update", "updateMany", "upsert", "createMany"];
  return { db: { accessRequest: Object.fromEntries(writes.map((write) => [write, jest.fn()])) } };
});
jest.mock("@/lib/auth/admin", () => ({
  getSessionContext: jest.fn(async () => ({ email: "ada@firm.invalid", name: "Ada Made-Up" })),
}));
jest.mock("@/lib/access/email");

const WHO = { email: "ada@firm.invalid", name: "Ada Made-Up", status: "pending" };
const GUEST = { tier: "guest", kind: "resource", detail: { resources: ["cv"] } };
const DEMO = { tier: "executive", kind: "demo" };
const REPO = { tier: "executive", kind: "repo" };
const [MAIL, FROM] = ["email:ada@firm.invalid", "ip:203.0.113.5"];
const ROWS = [
  ["guest/request", { resources: ["cv"], message: "Hello" }, MAIL, { ...GUEST, message: "Hello" }],
  ["guest/request", { resources: ["cv"] }, MAIL, { ...GUEST, message: null }],
  [
    "executive/demo",
    { slot: "Monday at ten", topic: "The site", message: "Hello" },
    FROM,
    { ...DEMO, detail: { slot: "Monday at ten", topic: "The site" }, message: "Hello" },
  ],
  [
    "executive/demo",
    { slot: "Monday at ten" },
    FROM,
    { ...DEMO, detail: { slot: "Monday at ten", topic: "" }, message: null },
  ],
  [
    "executive/repo",
    { repos: "the-foundry", purpose: "A review", message: "Hello" },
    FROM,
    { ...REPO, detail: { repos: "the-foundry", purpose: "A review" }, message: "Hello" },
  ],
  [
    "executive/repo",
    { repos: "the-foundry" },
    FROM,
    { ...REPO, detail: { repos: "the-foundry", purpose: "" }, message: null },
  ],
] as const;
const table = db.accessRequest as unknown as Record<string, jest.Mock>;
const WRITES = Object.keys(table);
const counted = jest.mocked(rateLimit);
const who = jest.mocked(getSessionContext);
const ask = async (at: string, sent: unknown): Promise<Response> => {
  const { POST } = (await import(`@/app/api/${at}/route`)) as {
    POST: (request: Request) => Promise<Response>;
  };
  return POST(
    new Request(`http://localhost/api/${at}`, { method: "POST", body: JSON.stringify(sent) }),
  );
};

describe("a request for access", () => {
  beforeEach(() => jest.clearAllMocks());

  it.each(ROWS)("%s saves who asked and for what, and counts once", async (at, sent, by, row) => {
    const response = await ask(at, sent);
    expect(response.status).toBe(200);
    expect(table.create.mock.calls).toStrictEqual([
      [{ data: { ...WHO, ...row, reviewToken: expect.any(String) } }],
    ]);
    expect(counted.mock.calls).toEqual([["access-request", by]]);
    for (const write of WRITES.slice(2)) expect(table[write]).not.toHaveBeenCalled();
  });

  it.each(ROWS)("%s calls a person without a name by the entry used", async (at, sent) => {
    who.mockResolvedValueOnce({ ...(await who()), name: "" } as never);
    await ask(at, sent);
    const name = at === "guest/request" ? "Guest" : "Executive";
    expect(table.create.mock.calls.map(([{ data }]) => data.name)).toEqual([name]);
  });

  it("guest/request saves and changes nothing while an earlier request waits", async () => {
    table.findFirst.mockResolvedValueOnce({ ...WHO, ...GUEST, reviewToken: "made-up-code" });
    const response = await ask("guest/request", { resources: ["cv"], message: "Hello" });
    expect(await response.json()).toEqual({ ok: true, status: "pending" });
    for (const write of WRITES.slice(1)) expect(table[write]).not.toHaveBeenCalled();
  });

  it.each(ROWS)("%s saves nothing once the limit is reached", async (at, sent) => {
    counted.mockResolvedValueOnce(false);
    const response = await ask(at, sent);
    expect(response.status).toBe(429);
    expect(table.create).not.toHaveBeenCalled();
  });
});
