import { headers } from "next/headers";
import { db } from "@/lib/db";
import { logConsent } from "@/lib/privacy/log";
import { COOKIE_POLICY_VERSION } from "@/lib/privacy/policy";

type Who = [name: string, given: { userId?: string | null }, saved: string | null];

jest.mock("@/lib/db", () => ({ db: { consentLog: { create: jest.fn() } } }));
jest.mock("next/headers", () => ({ headers: jest.fn() }));

const CARRIED: Record<string, string> = {
  "x-forwarded-for": "203.0.113.5, 10.0.0.1",
  "x-real-ip": "192.0.2.44",
  "user-agent": "a made-up browser",
};
const KINDS = ["grant", "withdraw", "update", "accept_terms", "accept_privacy"] as const;
const WHO: Who[] = [
  ["a signed-in person", { userId: "user_123" }, "user_123"],
  ["nobody signed in, the account left out", {}, null],
  ["nobody signed in, the account given as null", { userId: null }, null],
];
const create = db.consentLog.create as unknown as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(headers).mockResolvedValue({ get: (name: string) => CARRIED[name] ?? null } as never);
});

describe.each(WHO)("logConsent for %s", (_name, given, userId) => {
  it.each(KINDS)("saves the kind %s with account, choice and version only", async (action) => {
    const payload = { made: "up" };
    await logConsent({ ...given, action, payload });
    expect(create.mock.calls).toStrictEqual([
      [{ data: { userId, action, payload, policyVer: COOKIE_POLICY_VERSION } }],
    ]);
    expect(headers).not.toHaveBeenCalled();
  });
});
