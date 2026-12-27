import { render } from "@testing-library/react";
import CookiePage from "@/app/legal/cookies/page";
import { COOKIE_INVENTORY } from "@/lib/privacy/cookies";
import { COOKIE_POLICY_VERSION } from "@/lib/privacy/policy";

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
    expect(text).toContain(`Version ${COOKIE_POLICY_VERSION} · last updated 27 December 2026`);
  });
});
