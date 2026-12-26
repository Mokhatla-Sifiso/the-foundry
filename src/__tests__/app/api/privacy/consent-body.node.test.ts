import { POST } from "@/app/api/privacy/consent/route";
import { getSessionContext } from "@/lib/auth/admin";
import { logConsent } from "@/lib/privacy/log";
import { rateLimit } from "@/lib/rate-limit";

jest.mock("@/lib/auth/admin", () => ({ getSessionContext: jest.fn() }));
jest.mock("@/lib/privacy/log", () => ({ logConsent: jest.fn() }));
jest.mock("@/lib/rate-limit", () => ({ rateLimit: jest.fn(), clientIp: jest.fn(() => "1.2.3.4") }));

const CHOICES = { necessary: true, functional: false, analytics: true };
const CHOICE = JSON.stringify({ action: "update", choices: CHOICES });
const row = logConsent as jest.Mock;
const post = (body: string): Request =>
  new Request("http://localhost/api/privacy/consent", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });

beforeEach(() => {
  jest.clearAllMocks();
  (rateLimit as jest.Mock).mockResolvedValue(true);
  (getSessionContext as jest.Mock).mockResolvedValue(null);
  row.mockResolvedValue(undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("POST /api/privacy/consent, the body it is sent", () => {
  it("saves a choice sent in exactly 1,000 characters", async () => {
    const response = await POST(post(CHOICE.padEnd(1000)));
    expect(response.status).toBe(200);
    expect(row.mock.calls).toEqual([[{ userId: undefined, action: "update", payload: CHOICES }]]);
  });

  it("answers 400 for 1,001 characters and does not read them as JSON", async () => {
    const parse = jest.spyOn(JSON, "parse");
    const response = await POST(post(CHOICE.padEnd(1001)));
    expect(response.status).toBe(400);
    expect(parse).not.toHaveBeenCalled();
    expect(row).not.toHaveBeenCalled();
  });

  it.each([
    ["a key the site does not have beside the choice", `{"more":1,${CHOICE.slice(1)}`],
    ["a body that is not JSON", "{"],
    ["a body that is JSON and not an object", "null"],
  ])("answers 400 and saves nothing for %s", async (_name, body) => {
    const response = await POST(post(body));
    expect(response.status).toBe(400);
    expect(row).not.toHaveBeenCalled();
  });
});
