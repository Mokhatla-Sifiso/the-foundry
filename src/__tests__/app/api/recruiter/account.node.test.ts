import { DELETE } from "@/app/api/recruiter/account/route";
import { getSessionContext } from "@/lib/auth/admin";
import { auth } from "@/lib/auth/server";
import { db } from "@/lib/db";

jest.mock("next/headers", () => ({ headers: jest.fn(async () => new Headers()) }));
jest.mock("@/lib/auth/server", () => ({ auth: { api: { signOut: jest.fn() } } }));
jest.mock("@/lib/auth/admin", () => ({ getSessionContext: jest.fn() }));
jest.mock("@/lib/db", () => ({
  db: {
    $transaction: jest.fn(),
    user: { delete: jest.fn((sent) => ({ account: sent })) },
    accessRequest: { deleteMany: jest.fn((sent) => ({ requests: sent })) },
  },
}));

const WHO = { userId: "u1", email: "ada@firm.invalid", name: "Ada Made-Up", isAdmin: false };
const NOT_HERE =
  "Admin accounts can't be deleted from here. Remove the email from the admin whitelist first.";
const SITE = "https://mzwakhe.dev";
const NOT_OURS = "Requests must come from this site.";
const remove: (request: Request) => Promise<Response> = DELETE;
const send = (origin?: string): Promise<Response> => {
  const headers = { host: "inner.invalid", "x-forwarded-host": "mzwakhe.dev" };
  const sent = { method: "DELETE", headers: { ...headers, ...(origin && { origin }) } };
  return remove(new Request(`${SITE}/api/recruiter/account`, sent));
};
const who = jest.mocked(getSessionContext);
const together = db.$transaction as unknown as jest.Mock;
const out = auth.api.signOut as unknown as jest.Mock;
const error = jest.spyOn(console, "error").mockImplementation(() => undefined);

describe("DELETE /api/recruiter/account", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    who.mockResolvedValue(WHO);
    together.mockResolvedValue([]);
    out.mockResolvedValue(undefined);
  });

  it("deletes the account and the requests sent from its email together, then signs out", async () => {
    let early = -1;
    together.mockImplementation(async () => {
      await new Promise(setImmediate);
      early = out.mock.calls.length;
    });
    const response = await send(SITE);
    expect([response.status, await response.json()]).toEqual([200, { ok: true }]);
    expect(together.mock.calls.map(([steps]) => new Set(steps))).toEqual([
      new Set([
        { account: { where: { id: "u1" } } },
        { requests: { where: { email: WHO.email } } },
      ]),
    ]);
    for (const [step, where] of [
      [db.user.delete, { id: "u1" }],
      [db.accessRequest.deleteMany, { email: WHO.email }],
    ])
      expect((step as unknown as jest.Mock).mock.calls).toEqual([[{ where }]]);
    expect([early, out.mock.calls.length]).toEqual([0, 1]);
    expect(error).not.toHaveBeenCalled();
  });

  it("says that it failed, and leaves the person signed in, when the deletion fails", async () => {
    together.mockRejectedValue(new Error("made-up failure"));
    const response = await send();
    expect([response.status, await response.json()]).toEqual([
      500,
      { message: "Could not delete account." },
    ]);
    expect(out).not.toHaveBeenCalled();
    expect(error.mock.calls.map(([line]) => line)).toEqual(["[recruiter/account] delete failed"]);
  });

  it("answers that the account is deleted when signing out afterwards fails", async () => {
    out.mockRejectedValue(new Error("made-up failure"));
    const response = await send();
    expect([response.status, await response.json()]).toEqual([200, { ok: true }]);
    expect(together).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a visitor who is not signed in", null, 401, "Sign in required.", SITE],
    ["an administrator", { ...WHO, isAdmin: true }, 403, NOT_HERE, SITE],
    ["another website", WHO, 403, NOT_OURS, "https://other.example"],
    ["the origin null", WHO, 403, NOT_OURS, "null"],
  ])("deletes nothing for %s", async (_who, context, status, message, origin) => {
    who.mockResolvedValue(context);
    const response = await send(origin);
    expect([response.status, await response.json()]).toEqual([status, { message }]);
    expect(who).toHaveBeenCalledTimes(origin === SITE ? 1 : 0);
    for (const step of [together, db.user.delete, db.accessRequest.deleteMany, out])
      expect(step).not.toHaveBeenCalled();
  });
});
