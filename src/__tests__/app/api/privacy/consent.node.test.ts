import { POST } from "@/app/api/privacy/consent/route";
import { getSessionContext } from "@/lib/auth/admin";
import { ACCEPT_ALL, DEFAULT_REJECTED } from "@/lib/privacy/consent";
import { logConsent } from "@/lib/privacy/log";
import { rateLimit } from "@/lib/rate-limit";

jest.mock("next/headers", () => ({
  headers: jest.fn(async () => new Headers({ "x-forwarded-for": "1.2.3.4" })),
}));
jest.mock("@/lib/auth/admin", () => ({ getSessionContext: jest.fn() }));
jest.mock("@/lib/privacy/log", () => ({ logConsent: jest.fn() }));
jest.mock("@/lib/rate-limit", () => ({
  rateLimit: jest.fn(),
  clientIp: jest.requireActual("@/lib/rate-limit").clientIp,
}));

const KIND = "privacy-consent";
const SOME = { necessary: true, functional: true, analytics: false };
const SAVED = [
  ["grant", ACCEPT_ALL],
  ["withdraw", DEFAULT_REJECTED],
  ["update", SOME],
] as const;
const REFUSED: [name: string, body: unknown][] = [
  ["an action the site does not have", { action: "other", choices: SOME }],
  ["the action accept_terms", { action: "accept_terms", choices: SOME }],
  ["the action accept_privacy", { action: "accept_privacy", choices: SOME }],
  ["no choices", { action: "update" }],
  ["a choice the site does not have", { action: "update", choices: { ...SOME, marketing: true } }],
  ["a value that is not yes or no", { action: "update", choices: { ...SOME, analytics: "yes" } }],
  ["a functional choice of 1", { action: "update", choices: { ...SOME, functional: 1 } }],
  ["a missing choice", { action: "update", choices: { necessary: true, functional: true } }],
  ["the necessary cookies refused", { action: "update", choices: { ...SOME, necessary: false } }],
  ["a list for the choices", { action: "update", choices: [true, true, false] }],
  ["far too much", { action: "update", choices: SOME, more: "x".repeat(100_000) }],
];
const limit = rateLimit as jest.Mock;
const session = getSessionContext as jest.Mock;
const row = logConsent as jest.Mock;
const post = (body: unknown, address = "1.2.3.4"): Request =>
  new Request("http://localhost/api/privacy/consent", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": address },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  jest.clearAllMocks();
  limit.mockResolvedValue(true);
  session.mockResolvedValue(null);
  row.mockResolvedValue(undefined);
});

describe("POST /api/privacy/consent", () => {
  describe.each([
    ["a visitor who is not signed in", null, undefined],
    ["a signed-in visitor", { userId: "u1", email: "a@b.co", name: "A", isAdmin: false }, "u1"],
  ])("for %s", (_who, context, userId) => {
    it.each(SAVED)(
      "saves the choice sent with %s, whole and nothing else",
      async (action, choices) => {
        session.mockResolvedValue(context);
        const response = await POST(post({ action, choices }));
        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({ ok: true });
        expect(row.mock.calls).toEqual([[{ userId, action, payload: choices }]]);
      },
    );
  });

  it("asks its own limit once, by the network address", async () => {
    await POST(post({ action: "update", choices: SOME }));
    expect(limit.mock.calls).toEqual([[KIND, expect.stringContaining("1.2.3.4")]]);
  });

  it("counts each network address by itself", async () => {
    await POST(post({ action: "update", choices: SOME }, "5.6.7.8"));
    await POST(post({ action: "update", choices: SOME }, "9.10.11.12"));
    expect(limit.mock.calls).toEqual([
      [KIND, "ip:5.6.7.8"],
      [KIND, "ip:9.10.11.12"],
    ]);
  });

  it("answers 500 and writes one line when the choice could not be saved", async () => {
    const failure = new Error("made-up failure");
    const said = jest.spyOn(console, "error").mockImplementation(() => undefined);
    row.mockRejectedValue(failure);
    const response = await POST(post({ action: "update", choices: SOME }));
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ message: "Could not record consent." });
    expect(said.mock.calls).toEqual([["[privacy/consent]", failure]]);
    said.mockRestore();
  });

  it("answers 429 and saves nothing over the limit", async () => {
    limit.mockResolvedValue(false);
    const response = await POST(post({ action: "update", choices: SOME }));
    expect(response.status).toBe(429);
    expect(row).not.toHaveBeenCalled();
  });

  it.each(REFUSED)("answers 400 and saves nothing for %s", async (_name, body) => {
    const response = await POST(post(body));
    expect(response.status).toBe(400);
    expect(row).not.toHaveBeenCalled();
  });
});
