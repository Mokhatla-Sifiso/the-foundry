import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";

jest.mock("next/headers", () => ({
  headers: jest.fn(async () => new Headers({ "x-real-ip": "203.0.113.5", "user-agent": "jest" })),
}));
jest.mock("@/lib/rate-limit", () => ({
  rateLimit: jest.fn(async () => true),
  clientIp: jest.fn(() => "203.0.113.5"),
}));
jest.mock("@/lib/db", () => ({
  db: { accessRequest: { create: jest.fn(), findFirst: jest.fn() } },
}));
jest.mock("@/lib/auth/admin", () => ({
  getSessionContext: jest.fn(async () => ({ email: "ada@firm.invalid", name: "Ada Made-Up" })),
}));
jest.mock("@/lib/access/email");

const WHO = { email: "ada@firm.invalid", name: "Ada Made-Up", status: "pending" };
const ROWS = [
  [
    "guest/request",
    { resources: ["cv"], message: "Hello" },
    "email:ada@firm.invalid",
    { tier: "guest", kind: "resource", detail: { resources: ["cv"] }, message: "Hello" },
  ],
  [
    "executive/demo",
    { slot: "Monday at ten" },
    "ip:203.0.113.5",
    {
      tier: "executive",
      kind: "demo",
      detail: { slot: "Monday at ten", topic: "" },
      message: null,
    },
  ],
  [
    "executive/repo",
    { repos: "the-foundry" },
    "ip:203.0.113.5",
    {
      tier: "executive",
      kind: "repo",
      detail: { repos: "the-foundry", purpose: "" },
      message: null,
    },
  ],
] as const;
const saved = db.accessRequest.create as unknown as jest.Mock;
const counted = jest.mocked(rateLimit);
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
    expect(saved.mock.calls).toStrictEqual([
      [{ data: { ...WHO, ...row, reviewToken: expect.any(String) } }],
    ]);
    expect(counted.mock.calls).toEqual([["access-request", by]]);
  });

  it.each(ROWS)("%s saves nothing once the limit is reached", async (at, sent) => {
    counted.mockResolvedValueOnce(false);
    const response = await ask(at, sent);
    expect(response.status).toBe(429);
    expect(saved).not.toHaveBeenCalled();
  });
});
