import { COOKIE_INVENTORY } from "@/lib/privacy/cookies";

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
});
