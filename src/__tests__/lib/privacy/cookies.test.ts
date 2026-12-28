import { render } from "@testing-library/react";
import CookiePage from "@/app/legal/cookies/page";
import { COOKIE_INVENTORY } from "@/lib/privacy/cookies";

const NOTE = "On this site the name may begin with __Secure-.";

describe("the list of cookies", () => {
  it("holds these cookies, in this order, and no other", () => {
    expect(COOKIE_INVENTORY.map(({ name }) => name)).toEqual([
      "better-auth.session_token",
      "consent",
      "site-access",
      "site-access",
      "studio-theme",
      "_ga",
      "_ga_<container>",
    ]);
  });

  it("says what the sign-in cookie is for, and that its name may begin otherwise here", () => {
    expect(COOKIE_INVENTORY[0].purpose).toBe(
      `Identifies your authenticated session after sign-in so you don't have to verify your email on every request. ${NOTE}`,
    );
    expect(COOKIE_INVENTORY.filter(({ purpose }) => purpose.includes("__Secure-"))).toHaveLength(1);
  });

  it("is shown on the cookie page with that note, the version and the day it was updated", () => {
    const text = render(CookiePage()).container.textContent ?? "";
    expect(text).toContain(`request. ${NOTE}14 days`);
    const [, day] = /Version 2026-11-11\.v5 · last updated (\d+ \w+ \d{4})/.exec(text) ?? [];
    expect(Date.parse(`${day} UTC`)).toBeGreaterThanOrEqual(Date.UTC(2026, 11, 28));
    expect(text.match(/2 years, or until you change your answer to no/g)).toHaveLength(2);
  });

  it("says on the cookie page where the banner is opened again", () => {
    const text = (render(CookiePage()).container.textContent ?? "").replace(/[“”]/g, '"');
    expect(text).toContain(
      'Click "Cookie preferences" at the bottom of any page to reopen the consent banner at any time. Withdrawing consent does not retroactively erase data we already had your permission to process.',
    );
    expect(text).not.toContain("in the footer");
  });
});
