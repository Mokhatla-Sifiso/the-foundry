import { render, screen } from "@testing-library/react";
import PrivacyPage from "@/app/legal/privacy/page";
import { PRIVACY_POLICY_VERSION } from "@/lib/privacy/policy";

const SINCE = "27 December 2026";
const ASKED = "27 December 2026";
const [, NAMED = "", NUMBER] = /^(\d{4}-\d{2}-\d{2})\.v(\d+)$/.exec(PRIVACY_POLICY_VERSION) ?? [];
const DAY = new Date(`${NAMED}T00:00:00Z`).toLocaleDateString("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

describe("Privacy Policy: launch updates (FR-UG-10)", () => {
  it("has the section the sign-up's consent box links to", () => {
    render(<PrivacyPage />);
    expect(screen.getByRole("heading", { name: "Launch updates" })).toHaveAttribute(
      "id",
      "launch-updates",
    );
  });

  it("states what is stored, the basis, how long it is kept and how to withdraw", () => {
    const { container } = render(<PrivacyPage />);
    const section =
      container.querySelector("#launch-updates")?.nextElementSibling?.nextElementSibling;
    const text = section?.textContent ?? "";
    expect(text).toContain("your email address, when you gave consent");
    expect(text).toContain("No IP address or browser details are stored with your sign-up");
    expect(text).toContain("your consent");
    expect(text).toContain("A sign-up you never confirm is deleted after 7 days");
    expect(text).toContain("use the unsubscribe link");
  });
});

describe("Privacy Policy: the attempt counters", () => {
  it("says what the counters go by and what they limit, and gives the day it was updated", () => {
    const { container } = render(<PrivacyPage />);
    const text = container.textContent ?? "";
    expect(text).toContain(
      "Upstash (Redis), keeps short-lived attempt counters, by IP address or email address, that limit how often things such as sending a form, asking for a code or downloading a file can be repeated, to stop abuse.",
    );
    expect(text).toContain(
      "To stop abuse, the form counts attempts per IP address and per email address in short-lived counters.",
    );
    expect(text).not.toContain("expire within");
    expect(text).toContain(`Version ${PRIVACY_POLICY_VERSION} · last updated ${DAY}`);
  });
});

describe("Privacy Policy: consent records", () => {
  it("carries the twelfth version, named for a day from 28 December 2026 on", () => {
    expect([Number(NUMBER), NAMED >= "2026-12-28"]).toEqual([12, true]);
  });

  it("says what a consent record holds, and what one saved earlier may still hold", () => {
    const { container } = render(<PrivacyPage />);
    const text = container.textContent ?? "";
    expect(text).toContain(
      `Consent records: when you answer the cookie banner, or accept the Terms and this policy, I keep what you chose or accepted, what kind of answer it was, the policy version, the time, your account if you were signed in and, for an acceptance made through guest or executive entry, which of those two you used. From ${SINCE}, a new record holds no network address and no browser details. I keep these as a record of consent (GDPR Article 7). A record made while you are signed out does not say who made it. Saving a banner answer also counts attempts by network address for a short time, to stop abuse; that count is not part of the record.`,
    );
    expect(text).toContain(
      `Records saved on or before ${SINCE} may still hold your network address, your browser details and, if you were signed out, a code made from the two. These have not yet been removed.`,
    );
    expect(text).not.toContain("being cleared");
  });

  it("says that an account is kept until it is deleted, and names no deletion by age", () => {
    const { container } = render(<PrivacyPage />);
    const text = container.textContent ?? "";
    expect(text).toContain(
      "An account is kept until you delete it or ask me to delete it. Its sign-ins and the consent records linked to it go with it. When you delete it with “Delete my account”, so do the access requests sent with its email. Consent records that are not linked to an account are kept with no end date. None of these is deleted by age.",
    );
    expect(text).toContain("Legitimate interest (Art. 6(1)(f)), stopping abuse of the site, ");
    expect(text).toContain("anonymous cookieless performance monitoring (Vercel Speed Insights).");
    for (const gone of ["fraud", "user-agent", "udit logs", "24 months", "365 days", "anonymised"])
      expect(text).not.toContain(gone);
  });

  it("says that a new version of the policy does not bring back the cookie banner", () => {
    const { container } = render(<PrivacyPage />);
    const text = container.textContent ?? "";
    expect(text).toContain(
      "When this policy changes materially, the version at the top of the page changes. A new version of this policy does not by itself bring back the cookie banner.",
    );
    expect(text).not.toContain("re-confirm");
  });
});

describe("Privacy Policy: access requests", () => {
  it.each([
    `Access requests: when you ask for access through guest or executive entry, I keep your name, your email, what you asked for, your message, when you sent it, and what I decided and when. I use these to answer you. From ${ASKED}, no network address or browser details are saved with a request. Requests sent on or before ${ASKED} may still hold them; these have not yet been removed. A request stays until you ask me to delete it, or until you delete your account with "Delete my account", if the request was sent with that account's email. Each request is also emailed to me, and that copy stays until I delete it; ask me and I will delete both.`,
    "Contract / pre-contract (GDPR Art. 6(1)(b)), you give your details, at sign-up or in an access request, to take a step toward a hiring conversation or to get the access you ask for.",
    "Contact messages: when you use the contact form, your name, your email, what it is about and your message are emailed to me. The site does not save them in its database. I keep the email until I delete it; ask me and I will. Sending one counts attempts by network address for a short time, to stop abuse.",
    "Legitimate interest (Art. 6(1)(f)), stopping abuse of the site, answering the messages you send me, and anonymous cookieless performance monitoring (Vercel Speed Insights).",
    "Neon (Postgres database), stores user records, access requests and consent logs.",
    "My database is kept by Neon. The part of the site that saves data runs on Vercel in Washington, D.C., United States, and traffic may pass through Vercel's network in other places.",
    "Resend, delivers the one-time verification code, the emails about access requests, your contact form message, and the launch update confirmation and announcement.",
    'Access, export your account data as JSON via /recruiter → "Export my data". The file includes the access requests sent with your account\'s email. It does not hold everything: contact messages, a launch update sign-up, the emails I received about your requests and requests sent under another address are not in it. Email me and I will send you those. Cookie answers you gave while signed out are not in the file either, because they are not linked to an account.',
    'Erasure, delete your account via /recruiter → "Delete my account". Your profile data and the access requests sent with your account\'s email are deleted with it. Contact messages, a launch update sign-up, the emails I received about your requests and requests sent under another address do not go with it: email me and I will delete them. For a request sent under another address, you can also sign in with that address and delete its account. Cookie answers you gave while signed out are not deleted with your account either, because they are not linked to it.',
    "None of these is deleted by age. A sign-in that has run out may be removed if its browser comes back with it.",
  ])("says: %s", (words) => {
    const { container } = render(<PrivacyPage />);
    expect((container.textContent ?? "").replace(/[“”]/g, '"')).toContain(words);
  });

  it("does not say that the requests are left out of the file or stay after the deletion", () => {
    const { container } = render(<PrivacyPage />);
    expect(container.textContent).not.toMatch(
      /until you ask me to delete it\.|the profile data with it|That file does not|may hold details|send you the rest|Access requests, contact|own code runs/,
    );
  });

  it("does not say that the export or the deletion is of everything, or where data is", () => {
    const { container } = render(<PrivacyPage />);
    expect(container.textContent).not.toMatch(
      /everything I hold|all associated|primarily in the EU|EU region|EU-West-2/,
    );
  });
});

describe("Privacy Policy: analytics", () => {
  it("says what the usage analytics are, and that they need consent", () => {
    const { container } = render(<PrivacyPage />);
    const text = container.textContent ?? "";
    expect(text).toContain(
      "With your consent, I also collect usage analytics on this site, plus cookieless, anonymous page-load performance metrics that need no consent.",
    );
    expect(text).toContain(
      "processes usage analytics, with a random ID for your browser, when you consent.",
    );
    expect(text).toContain(
      "only if you accept analytics cookies: pages viewed, the address of the page you came from, on this site or another, without anything after a “?”, approximate location, device and browser, and a random client ID, collected through Google Analytics",
    );
    expect(text).not.toMatch(/anonymous usage analytics|across the whole site/);
  });
});

describe("Privacy Policy: accounts and sign-ins", () => {
  const words = (): string => {
    const { container } = render(<PrivacyPage />);
    return (container.textContent ?? "").replace(/[“”]/g, '"').replace(/’/g, "'");
  };

  it.each([
    "Account details: when you enter the emailed code at guest, executive or recruiter entry, the site makes an account with your email address, if you have none yet, also if you go no further. It holds your name and email; recruiter sign-up adds your company, the role you're hiring for and a company website / LinkedIn URL.",
    "Sign-ins: each time you enter a code, at any entry, I keep when that sign-in started and when it runs out, so that you stay signed in. From ",
    'Guest and executive entry make an account too: to delete it with its sign-ins, open /recruiter, sign in with the same email and use "Delete my account".',
    "For each sign-in the file gives when it started and, where an older one still holds them, the network address and browser details. It does not give when it was renewed or runs out.",
  ])("says: %s", (sentence) => {
    expect(words()).toContain(sentence);
  });

  it("names one day from which a new sign-in keeps no address and no browser", () => {
    const [, day, before] =
      /From (\d+ \w+ \d{4}), no network address or browser details are kept with a new sign-in\. Sign-ins made on or before (\d+ \w+ \d{4}) may still hold them; these have not yet been removed\./.exec(
        words(),
      ) ?? [];
    expect(before).toBe(day);
    expect(Date.parse(`${day} UTC`)).toBeGreaterThanOrEqual(Date.UTC(2026, 11, 27));
  });
});

describe("Privacy Policy: taking consent back", () => {
  it("says where the cookie banner is opened again", () => {
    const { container } = render(<PrivacyPage />);
    const text = (container.textContent ?? "").replace(/[“”]/g, '"');
    expect(text).toContain(
      'Withdraw consent, reopen the cookie banner at any time with "Cookie preferences" at the bottom of any page. If you change your answer to no, Google\'s cookies are removed from this browser and counting stops in every open tab.',
    );
    expect(text).not.toContain("from the footer");
  });
});
