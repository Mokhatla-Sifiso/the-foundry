import { POST as executiveReview } from "@/app/api/executive/review/route";
import { POST as executiveStart } from "@/app/api/executive/start/route";
import { POST as executiveVerify } from "@/app/api/executive/verify/route";
import { POST as guestReview } from "@/app/api/guest/review/route";
import { POST as guestStart } from "@/app/api/guest/start/route";
import { POST as guestVerify } from "@/app/api/guest/verify/route";
import { POST as signInStart } from "@/app/api/recruiter/signin/start/route";
import { POST as signInVerify } from "@/app/api/recruiter/signin/verify/route";
import { POST as signOut } from "@/app/api/recruiter/signout/route";
import { POST as signUpStart } from "@/app/api/recruiter/signup/start/route";
import { POST as signUpVerify } from "@/app/api/recruiter/signup/verify/route";
import { reviewExecutiveRequest } from "@/lib/access/executive";
import { reviewGuestRequest } from "@/lib/access/guest";
import { isWhitelisted } from "@/lib/auth/admin";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";

type Post = (request: Request) => Promise<Response>;
type Origin = [name: string, origin: string | null];

jest.mock("next/headers", () => ({
  headers: jest.fn(async () => new Headers({ "x-forwarded-for": "1.2.3.4" })),
}));
jest.mock("@/lib/rate-limit", () => ({
  rateLimit: jest.fn(async () => true),
  clientIp: jest.fn(() => "1.2.3.4"),
}));
jest.mock("@/lib/db", () => ({
  db: {
    user: { findUnique: jest.fn(async () => ({ id: "u1" })), update: jest.fn(async () => ({})) },
    adminWhitelist: { findUnique: jest.fn(async () => null) },
    recruiterProfile: { upsert: jest.fn() },
    $transaction: jest.fn(async () => []),
  },
}));
jest.mock("@/lib/auth/server", () => ({
  auth: {
    api: {
      sendVerificationOTP: jest.fn(async () => ({ success: true })),
      signInEmailOTP: jest.fn(async () => ({ user: { id: "u1", name: "Ada Made-Up" } })),
      signOut: jest.fn(async () => ({ success: true })),
    },
  },
}));
jest.mock("@/lib/auth/admin", () => ({ isWhitelisted: jest.fn(async () => false) }));
jest.mock("@/lib/auth/profile", () => ({ fetchAccount: jest.fn(async () => ({ id: "u1" })) }));
jest.mock("@/lib/privacy/log", () => ({ logConsent: jest.fn() }));
jest.mock("@/lib/access/guest", () => ({ reviewGuestRequest: jest.fn() }));
jest.mock("@/lib/access/executive", () => ({ reviewExecutiveRequest: jest.fn() }));

const SITE = "https://mzwakhe.dev";
const NOT_FROM_HERE = { message: "Requests must come from this site." };
const HANDLED = "Handled for the test.";
const OTHER: Origin = ["another website", "https://other.example"];
const OPAQUE: Origin = ["the origin null", "null"];
const OWN: Origin = ["the site's own origin", SITE];
const UNNAMED: Origin = ["no origin", null];
const BEHIND: [...Origin, string] = [
  "the site's own origin behind the host's own address",
  SITE,
  "inner.invalid",
];
const PERSON = JSON.stringify({
  email: "ada@firm.invalid",
  otp: "123456",
  name: "Ada Made-Up",
  company: "Firm",
  role: "Tester",
  url: "firm.invalid",
  acceptedTerms: true,
  acceptedPrivacy: true,
});
const ADDRESSES: [at: string, post: Post, asks: keyof typeof auth.api][] = [
  ["/api/guest/start", guestStart, "sendVerificationOTP"],
  ["/api/guest/verify", guestVerify, "signInEmailOTP"],
  ["/api/executive/start", executiveStart, "sendVerificationOTP"],
  ["/api/executive/verify", executiveVerify, "signInEmailOTP"],
  ["/api/recruiter/signin/start", signInStart, "sendVerificationOTP"],
  ["/api/recruiter/signin/verify", signInVerify, "signInEmailOTP"],
  ["/api/recruiter/signup/start", signUpStart, "sendVerificationOTP"],
  ["/api/recruiter/signup/verify", signUpVerify, "signInEmailOTP"],
  ["/api/recruiter/signout", signOut, "signOut"],
];
const REVIEWS: [at: string, post: Post, review: jest.Mock][] = [
  ["/api/guest/review", guestReview, jest.mocked(reviewGuestRequest)],
  ["/api/executive/review", executiveReview, jest.mocked(reviewExecutiveRequest)],
];
const ASKED = [rateLimit, isWhitelisted, ...Object.values(auth.api), ...Object.values(db)].flatMap(
  (asked) => (typeof asked === "function" ? [asked] : Object.values(asked as object)),
);
const send = (at: string, origin: string | null, body: BodyInit, inner = ""): Request =>
  new Request(SITE + at, {
    method: "POST",
    headers: {
      ...(inner ? { host: inner, "x-forwarded-host": "mzwakhe.dev" } : { host: "mzwakhe.dev" }),
      ...(origin === null ? {} : { origin }),
    },
    body,
  });

afterEach(() => jest.clearAllMocks());

describe.each(ADDRESSES)("%s", (at, post, asks) => {
  it.each([OTHER, OPAQUE])("refuses %s before it reads or asks anything", async (_name, origin) => {
    const request = send(at, origin, PERSON);
    const answer = await post(request);
    expect([answer.status, await answer.json()]).toEqual([403, NOT_FROM_HERE]);
    expect(request.bodyUsed).toBe(false);
    expect(ASKED).toHaveLength(10);
    for (const asked of ASKED) expect(asked).not.toHaveBeenCalled();
  });

  it.each([[...OWN, ""], [...UNNAMED, ""], BEHIND])("answers %s", async (_name, origin, inner) => {
    const answer = await post(send(at, origin, PERSON, inner));
    expect(answer.status).toBe(200);
    expect(auth.api[asks]).toHaveBeenCalledTimes(1);
  });
});

describe.each(REVIEWS)("%s", (at, post, review) => {
  const cases = [OPAQUE, UNNAMED, OWN].flatMap(([name, origin]) =>
    ["approve", "reject"].map((action) => ({ name, origin, action })),
  );

  it.each(cases)("handles a form to $action from $name", async ({ origin, action }) => {
    review.mockResolvedValue({ ok: true, message: HANDLED });
    const answer = await post(send(at, origin, new URLSearchParams({ token: "tok", action })));
    expect(answer.status).toBe(200);
    expect(await answer.text()).toContain(HANDLED);
    expect(review.mock.calls).toEqual([["tok", action]]);
  });
});
