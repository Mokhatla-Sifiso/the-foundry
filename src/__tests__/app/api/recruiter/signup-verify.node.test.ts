import { POST } from "@/app/api/recruiter/signup/verify/route";
import { fetchAccount } from "@/lib/auth/profile";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { logConsent } from "@/lib/privacy/log";
import { PRIVACY_POLICY_VERSION, TERMS_VERSION } from "@/lib/privacy/policy";

jest.mock("next/headers", () => ({
  headers: jest.fn(async () => new Headers({ "x-real-ip": "203.0.113.5", "user-agent": "jest" })),
}));
jest.mock("@/lib/auth/server", () => ({ auth: { api: { signInEmailOTP: jest.fn() } } }));
jest.mock("@/lib/auth/admin", () => ({ isWhitelisted: jest.fn(async () => false) }));
jest.mock("@/lib/auth/profile", () => ({ fetchAccount: jest.fn() }));
jest.mock("@/lib/rate-limit", () => ({
  rateLimit: jest.fn(async () => true),
  clientIp: jest.fn(() => "203.0.113.5"),
}));
jest.mock("@/lib/privacy/log", () => ({ logConsent: jest.fn() }));
jest.mock("@/lib/db", () => ({
  db: {
    $transaction: jest.fn(),
    user: { update: jest.fn((sent) => ({ user: sent })) },
    recruiterProfile: { upsert: jest.fn((sent) => ({ profile: sent })) },
  },
}));

const PERSON = { name: "Ada Made-Up", company: "Firm", role: "Tester", url: "firm.invalid" };
const ACCOUNT = { id: "u1", ...PERSON };
const signIn = auth.api.signInEmailOTP as unknown as jest.Mock;
const saved = db.$transaction as unknown as jest.Mock;
const row = logConsent as jest.Mock;
const confirm = (): Promise<Response> =>
  POST(
    new Request("http://localhost/api/recruiter/signup/verify", {
      method: "POST",
      body: JSON.stringify({
        ...PERSON,
        email: "Ada@Firm.invalid",
        otp: "123456",
        acceptedTerms: true,
        acceptedPrivacy: true,
      }),
    }),
  );

beforeEach(() => {
  jest.clearAllMocks();
  (fetchAccount as jest.Mock).mockResolvedValue(ACCOUNT);
});

describe("POST /api/recruiter/signup/verify", () => {
  it("saves what a confirmed sign-up holds, for the person who confirmed it", async () => {
    signIn.mockResolvedValue({ user: { id: "u1" } });
    const response = await confirm();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ account: ACCOUNT });
    expect(signIn.mock.calls[0][0].body).toEqual({ email: "ada@firm.invalid", otp: "123456" });
    const accepted = {
      acceptedTermsAt: expect.any(Date),
      acceptedPrivacyAt: expect.any(Date),
      acceptedTermsVer: TERMS_VERSION,
      acceptedPrivacyVer: PRIVACY_POLICY_VERSION,
    };
    const { name, ...profile } = PERSON;
    expect(saved.mock.calls).toEqual([
      [
        [
          { user: { where: { id: "u1" }, data: { name, emailVerified: true, ...accepted } } },
          {
            profile: {
              where: { userId: "u1" },
              update: profile,
              create: { userId: "u1", ...profile },
            },
          },
        ],
      ],
    ]);
    expect(row).toHaveBeenCalledTimes(2);
    expect(row.mock.calls.map(([sent]) => sent)).toEqual(
      expect.arrayContaining([
        { userId: "u1", action: "accept_terms", payload: { version: TERMS_VERSION } },
        { userId: "u1", action: "accept_privacy", payload: { version: PRIVACY_POLICY_VERSION } },
      ]),
    );
  });

  it("saves nothing when the code is refused", async () => {
    signIn.mockRejectedValue(new Error("Invalid OTP"));
    const response = await confirm();
    expect(response.status).toBe(401);
    expect(saved).not.toHaveBeenCalled();
    expect(row).not.toHaveBeenCalled();
  });
});
