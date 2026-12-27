import { GET } from "@/app/api/recruiter/data/route";
import { db } from "@/lib/db";

type Fields = Record<string, unknown>;
type Asked = { include: { sessions: { select: Fields } } };

jest.mock("@/lib/auth/admin", () => ({
  getSessionContext: async () => ({ userId: "u1", email: "ada@firm.invalid" }),
}));
jest.mock("@/lib/db", () => ({
  db: {
    user: { findUnique: jest.fn() },
    accessRequest: { findMany: async () => [] },
  },
}));

const CREATED = { createdAt: "2026-12-01T10:00:00.000Z" };
const OLDER = { id: "s1", ipAddress: "203.0.113.9", userAgent: "a made-up browser", ...CREATED };
const NEWER = { id: "s2", ipAddress: null, userAgent: null, ...CREATED };
const REST = {
  token: "a made-up word",
  userId: "u1",
  expiresAt: "a later day",
  updatedAt: "a day",
};

describe("the sign-ins in GET /api/recruiter/data", () => {
  it("are given with what each one holds, an older one with its address and browser", async () => {
    jest.mocked(db.user.findUnique as unknown as jest.Mock).mockImplementation(
      async ({ include }: Asked): Promise<Fields> => ({
        id: "u1",
        sessions: [OLDER, NEWER].map((row) =>
          Object.fromEntries(
            Object.entries({ ...row, ...REST }).filter(
              ([key]) => include.sessions.select[key] === true,
            ),
          ),
        ),
      }),
    );
    expect((await (await GET()).json()).sessions).toEqual([OLDER, NEWER]);
  });
});
