import { MailNotSentError, whyNotSent, whyRefused } from "@/lib/mail-error";

describe("why a mail was not sent", () => {
  it("gives the status number only when it is a whole number from 400 to 599", () => {
    expect(whyRefused({ statusCode: 429 })).toBe("status 429");
    expect(whyRefused({ statusCode: "429 for jordan@acme.co" })).toBe("no answer");
    expect(whyRefused({ statusCode: 200 })).toBe("no answer");
    expect(whyRefused(null)).toBe("no answer");
  });

  it("gives the log the word of a mail error, and nothing of any other error", () => {
    const noKey = new MailNotSentError("sign-in code", "no key", "RESEND_API_KEY missing");
    expect(whyNotSent(noKey)).toBe("no key");
    expect(whyNotSent(new Error("jordan@acme.co"))).toBe("unknown");
  });
});
