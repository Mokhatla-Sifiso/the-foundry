import { format } from "node:util";
import { CONTACT_INTENTS } from "@/lib/constants";
import { db } from "@/lib/db";

type Mail = { to: string; replyTo?: string; text: string };
type Row = [mail: string, at: string, sent: unknown, status: number, says: string[][]];

const mockSend = jest.fn();

jest.mock("resend", () => ({
  Resend: jest.fn().mockImplementation(() => ({ emails: { send: mockSend } })),
}));
jest.mock("next/headers", () => ({
  headers: jest.fn(async () => new Headers({ "x-forwarded-for": "1.2.3.4", "user-agent": "jest" })),
}));
jest.mock("@/lib/rate-limit", () => ({
  rateLimit: jest.fn(async () => true),
  clientIp: jest.fn(() => "1.2.3.4"),
}));
jest.mock("@/lib/db", () => ({
  db: {
    accessRequest: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    adminWhitelist: { findUnique: jest.fn() },
    updateSubscriber: { findUnique: jest.fn(), upsert: jest.fn() },
  },
}));
jest.mock("@/lib/auth/server", () => ({ auth: { api: { getSession: jest.fn() } } }));

const EMAIL = "jordan@acme.co";
const NAME = "Jordan Pillay";
const CODE = "481516";
const PRIVATE = [EMAIL, NAME, CODE, "could not deliver"];
const CONSOLE = ["log", "info", "warn", "error", "debug", "trace"] as const;
const ORIGINAL_ENV = process.env;
const PENDING = {
  id: "r1",
  email: EMAIL,
  name: NAME,
  tier: "guest",
  status: "pending",
  reviewToken: "tok",
  detail: { resources: ["cv"] },
  message: null,
  expiresAt: null,
};
const said = (mail: Mail): string =>
  `could not deliver to ${mail.to}, reply to ${mail.replyTo}: ${mail.text}`;
const WAYS: [way: string, answer: (mail: Mail) => Promise<unknown>][] = [
  ["refuses the mail", async (mail) => ({ data: null, error: { message: said(mail) } })],
  ["cannot be reached", async (mail) => Promise.reject(new Error(said(mail)))],
];
const SENDERS: [file: string, send: () => Promise<void>][] = [
  [
    "src/lib/access/email.ts",
    async () => (await import("@/lib/access/email")).sendGuestReceipt(EMAIL, NAME),
  ],
  [
    "src/lib/auth/email.ts",
    async () => (await import("@/lib/auth/email")).sendOtpEmail(EMAIL, CODE),
  ],
  [
    "src/lib/updates/email.ts",
    async () => {
      const { linksFor, sendConfirmation } = await import("@/lib/updates/email");
      await sendConfirmation(EMAIL, linksFor(CODE, CODE));
    },
  ],
];
const both = (tag: string): string[][] => [
  [`[${tag}]`, "receipt"],
  [`[${tag}]`, "owner notification"],
];
const ROWS: Row[] = [
  [
    "a guest request and its receipt",
    "/api/guest/request",
    { resources: ["cv"] },
    502,
    both("guest"),
  ],
  ["a guest request sent again", "/api/guest/request", null, 502, both("guest")],
  [
    "a demo request and its receipt",
    "/api/executive/demo",
    { slot: "Monday at ten" },
    502,
    both("executive/demo"),
  ],
  [
    "a repository request and its receipt",
    "/api/executive/repo",
    { repos: "the-foundry" },
    502,
    both("executive/repo"),
  ],
  ["a guest's approval", "/api/guest/review", "approve", 200, [["[guest/review]"]]],
  ["a guest's refusal", "/api/guest/review", "reject", 200, [["[guest/review]"]]],
  [
    "a message to the owner",
    "/api/contact",
    {
      name: NAME,
      email: EMAIL,
      intent: CONTACT_INTENTS[0].value,
      message: "Ten characters or more.",
    },
    500,
    [["[contact]"]],
  ],
  [
    "the confirmation of a sign-up for updates",
    "/api/updates/subscribe",
    { email: EMAIL, consent: true },
    500,
    [["[updates/subscribe]"]],
  ],
];
const written = (): string[] =>
  CONSOLE.flatMap((method) =>
    jest.mocked(console[method]).mock.calls.map((call) => format(...call)),
  );
const ask = async (at: string, sent: unknown): Promise<Response> => {
  const body = new FormData();
  body.set("token", "tok");
  body.set("action", String(sent));
  const { POST } = (await import(`@/app${at}/route`)) as {
    POST: (request: Request) => Promise<Response>;
  };
  (db.accessRequest.findFirst as unknown as jest.Mock).mockResolvedValue(sent ? null : PENDING);
  return POST(
    new Request(`http://localhost${at}`, {
      method: "POST",
      body: typeof sent === "string" ? body : JSON.stringify(sent ?? {}),
    }),
  );
};

describe("a mail that is not sent, on the live setting", () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    process.env = { ...ORIGINAL_ENV, NODE_ENV: "production", RESEND_API_KEY: "re_test_key" };
    for (const method of CONSOLE) jest.spyOn(console, method).mockImplementation(() => undefined);
    (db.accessRequest.findUnique as unknown as jest.Mock).mockResolvedValue(PENDING);
    const { auth } = await import("@/lib/auth/server");
    (auth.api.getSession as unknown as jest.Mock).mockResolvedValue({
      user: { id: "u1", email: EMAIL, name: NAME },
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.env = ORIGINAL_ENV;
  });

  describe.each(WAYS)("when the mail service %s", (_way, answer) => {
    it.each(SENDERS)("%s raises one fixed error and writes nothing", async (_file, send) => {
      mockSend.mockImplementation(answer);
      const first = await send().catch((error: unknown) => error);
      mockSend.mockImplementation((mail: Mail) => answer({ ...mail, text: "other words" }));
      const second = await send().catch((error: unknown) => error);
      expect(first).toBeInstanceOf(Error);
      expect((first as Error).message).toContain("no answer");
      for (const held of PRIVATE) expect(format(first)).not.toContain(held);
      expect(second).toMatchObject({ message: (first as Error).message });
      expect(written()).toEqual([]);
    });

    it.each(ROWS)(
      "the log says which mail, and nothing of the person or of the mail: %s",
      async (_mail, at, sent, status, says) => {
        mockSend.mockImplementation(answer);
        const response = await ask(at, sent);
        const lines = written();
        expect(mockSend).toHaveBeenCalled();
        expect(response.status).toBe(status);
        for (const held of PRIVATE) expect(lines.join("\n")).not.toContain(held);
        for (const held of PRIVATE) expect(await response.clone().text()).not.toContain(held);
        for (const words of says)
          expect(lines.filter((line) => words.every((word) => line.includes(word)))).not.toEqual(
            [],
          );
      },
    );
  });

  it.each(ROWS)("writes nothing when the mail is sent: %s", async (_mail, at, sent) => {
    mockSend.mockResolvedValue({ data: { id: "mail_1" }, error: null });
    const response = await ask(at, sent);
    expect(mockSend).toHaveBeenCalled();
    expect(response.ok).toBe(true);
    expect(written()).toEqual([]);
  });

  it.each(SENDERS)("%s writes nothing when no key is set", async (_file, send) => {
    delete process.env.RESEND_API_KEY;
    await jest.isolateModulesAsync(async () => {
      await expect(send()).rejects.toMatchObject({
        why: "no key",
        message: expect.stringContaining("RESEND_API_KEY missing"),
      });
    });
    expect(written()).toEqual([]);
  });
});
