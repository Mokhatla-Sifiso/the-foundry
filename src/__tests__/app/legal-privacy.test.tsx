import { render, screen } from "@testing-library/react";
import PrivacyPage from "@/app/legal/privacy/page";
import { PRIVACY_POLICY_VERSION } from "@/lib/privacy/policy";

const SINCE = "27 December 2026";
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
  it("carries a version from the sixth on, named for a day from 27 December 2026 on", () => {
    expect([Number(NUMBER) >= 6, NAMED >= "2026-12-27"]).toEqual([true, true]);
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
      "An account is kept until you delete it or ask me to delete it. Its sign-ins and the consent records linked to it go with it. Consent records that are not linked to an account are kept with no end date. None of these is deleted by age.",
    );
    expect(text).toContain("user-agent of the device that signed in");
    expect(text).toContain("Legitimate interest (Art. 6(1)(f)), fraud prevention, ");
    expect(text).toContain("anonymous cookieless performance monitoring (Vercel Speed Insights).");
    for (const gone of ["udit logs", "24 months", "365 days", "anonymised"])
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
