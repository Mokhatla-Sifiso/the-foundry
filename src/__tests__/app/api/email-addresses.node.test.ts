import { sendContactToOwner } from "@/lib/access/email";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { subscribe } from "@/lib/updates/subscribers";

jest.mock("next/headers", () => ({
  headers: jest.fn(async () => new Headers({ "x-forwarded-for": "1.2.3.4" })),
}));
jest.mock("@/lib/rate-limit", () => ({ rateLimit: jest.fn(), clientIp: jest.fn(() => "1.2.3.4") }));
jest.mock("@/lib/db", () => ({
  db: {
    adminWhitelist: { findUnique: jest.fn(), upsert: jest.fn() },
    user: { findUnique: jest.fn() },
  },
}));
jest.mock("@/lib/auth/server", () => ({
  auth: {
    api: { sendVerificationOTP: jest.fn(), signInEmailOTP: jest.fn(), getSession: jest.fn() },
  },
}));
jest.mock("@/lib/access/email", () => ({ sendContactToOwner: jest.fn() }));
jest.mock("@/lib/updates/subscribers", () => ({ subscribe: jest.fn() }));

const NO_ADDRESS = { message: "Enter a valid email address." };
const WRONG_FIELD = { ...NO_ADDRESS, field: "email" };
const NOT_SENT = { message: "Could not send your code. Please try again in a few minutes." };
const OWNER = "owner@firm.invalid";
const ADA = "ada@firm.invalid";
const MOST = `${"a".repeat(241)}@firm.invalid`;
const OVER = `a${MOST}`;
const ROWS: [at: string, refusal: object][] = [
  ["/api/recruiter/signup/start", WRONG_FIELD],
  ["/api/recruiter/signup/verify", WRONG_FIELD],
  ["/api/recruiter/signin/start", NO_ADDRESS],
  ["/api/recruiter/signin/verify", NO_ADDRESS],
  ["/api/guest/start", NO_ADDRESS],
  ["/api/guest/verify", NO_ADDRESS],
  ["/api/executive/start", NO_ADDRESS],
  ["/api/executive/verify", NO_ADDRESS],
  ["/api/contact", { message: "Please enter a valid email." }],
  ["/api/admin/whitelist", { message: "A valid email is required." }],
  [
    "/api/updates/subscribe",
    { message: "Enter an email address like name@company.com.", field: "email" },
  ],
];
const send = auth.api.sendVerificationOTP as unknown as jest.Mock;
const listed = db.adminWhitelist.findUnique as unknown as jest.Mock;
const WORK = [
  rateLimit,
  listed,
  db.adminWhitelist.upsert,
  db.user.findUnique,
  send,
  auth.api.signInEmailOTP,
  sendContactToOwner,
  subscribe,
] as unknown as jest.Mock[];
const reached = (address: string): boolean =>
  WORK.some((work) => JSON.stringify(work.mock.calls).includes(address));
const ask = async (at: string, email: string): Promise<Response> => {
  const { POST } = (await import(`@/app${at}/route`)) as {
    POST: (request: Request) => Promise<Response>;
  };
  const body = {
    email,
    otp: "123456",
    name: "Ada Made-Up",
    company: "Firm",
    role: "Tester",
    url: "firm.invalid",
    acceptedTerms: true,
    acceptedPrivacy: true,
    consent: true,
    intent: "other",
    message: "Ten characters or more.",
  };
  return POST(new Request(`http://localhost${at}`, { method: "POST", body: JSON.stringify(body) }));
};

beforeEach(() => {
  jest.clearAllMocks();
  for (const work of WORK) work.mockResolvedValue(null);
  (rateLimit as jest.Mock).mockResolvedValue(true);
  (db.user.findUnique as unknown as jest.Mock).mockResolvedValue({ id: "u1" });
  listed.mockImplementation(async ({ where }) =>
    where.email === OWNER ? { name: "Owner" } : null,
  );
  (auth.api.getSession as unknown as jest.Mock).mockResolvedValue({
    user: { id: "u0", email: OWNER, name: "Owner" },
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe.each(ROWS)("an email address sent to %s", (at, refusal) => {
  it("is refused at 255 characters, before the limit, the database and the library", async () => {
    const response = await ask(at, OVER);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual(refusal);
    expect(reached(OVER)).toBe(false);
    expect(rateLimit).not.toHaveBeenCalled();
  });

  it("is taken at 254 characters", async () => {
    const response = await ask(at, MOST);
    expect(response.status).not.toBe(400);
    expect(reached(MOST)).toBe(true);
  });
});

describe("POST /api/recruiter/signup/start when the code cannot be sent", () => {
  it.each([
    ["an error with words of its own", new Error("Unique constraint failed on the fields: (`id`)")],
    ["an error without words", new Error("")],
    ["something thrown that is not an error", "thrown"],
  ])("answers the one sentence for %s, and the log says where", async (_name, thrown) => {
    send.mockRejectedValue(thrown);
    const logged = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await ask("/api/recruiter/signup/start", ADA);
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual(NOT_SENT);
    expect(logged.mock.calls).toEqual([["[recruiter/signup/start]", expect.anything()]]);
  });
});
