import { NotifyError, notifyOwner } from "@/lib/access/notify";
import { MailNotSentError, whyNotSent, whyRefused } from "@/lib/mail-error";

describe("why a mail was not sent", () => {
  it("gives the status number only when it is a whole number from 400 to 599", () => {
    expect(whyRefused({ statusCode: 429 })).toBe("status 429");
    expect(whyRefused({ statusCode: "429 for jordan@acme.co" })).toBe("no answer");
    expect(whyRefused({ statusCode: 200 })).toBe("no answer");
    expect(whyRefused(null)).toBe("no answer");
    for (const statusCode of [400, 599])
      expect(whyRefused({ statusCode })).toBe(`status ${statusCode}`);
    for (const statusCode of [399, 600, 429.5])
      expect(whyRefused({ statusCode })).toBe("no answer");
  });

  it("gives the log the word of a mail error, and nothing of any other error", () => {
    const noKey = new MailNotSentError("sign-in code", "no key", "RESEND_API_KEY missing");
    expect(whyNotSent(noKey)).toBe("no key");
    expect(whyNotSent(new Error("jordan@acme.co"))).toBe("unknown");
  });

  it("gives each of a request's two lines its word, and nothing else of the error", async () => {
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const receipt = Promise.reject(new MailNotSentError("access request", "status 429"));
    const owner = Promise.reject(new Error("jordan@acme.co"));
    await expect(notifyOwner("guest", owner, receipt)).rejects.toBeInstanceOf(NotifyError);
    expect(log.mock.calls).toEqual([
      ["[guest] receipt not sent: status 429"],
      ["[guest] owner notification not sent: unknown"],
    ]);
    log.mockRestore();
  });
});
