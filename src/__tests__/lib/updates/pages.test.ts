import { DATA_CONTROLLER } from "@/lib/privacy/policy";
import { RATE_LIMITED, SERVER_ERROR } from "@/lib/updates/messages";
import { confirmView, unsubscribeView } from "@/lib/updates/pages";

const TOKEN = "A".repeat(43);

describe("confirmView", () => {
  it("offers the Confirm button for a well-formed token", () => {
    expect(confirmView({ token: TOKEN })).toMatchObject({
      title: "Confirm your email",
      muted: false,
      alert: undefined,
      action: { kind: "form", endpoint: "/api/updates/confirm", token: TOKEN, label: "Confirm" },
    });
  });

  it.each([
    ["limited", RATE_LIMITED],
    ["error", SERVER_ERROR],
  ])("offers Confirm again with the approved line after %s", (status, alert) => {
    expect(confirmView({ status, token: TOKEN })).toMatchObject({
      title: "Confirm your email",
      alert,
      action: { kind: "form", token: TOKEN },
    });
  });

  it("shows the confirmation, with the way back to the site", () => {
    expect(confirmView({ status: "confirmed" })).toMatchObject({
      title: "You're on the list",
      icon: "check",
      action: { kind: "link", href: "/", label: "Back to the site" },
    });
  });

  it("explains an expired link and offers a fresh sign-up on the gate", () => {
    expect(confirmView({ status: "expired" })).toMatchObject({
      title: "This link has expired",
      muted: true,
      action: { kind: "link", href: "/upgrades", label: "Sign up again" },
    });
  });

  it.each([
    { status: "invalid" },
    { token: "short" },
    { token: "" },
    { status: "limited" },
    { token: [TOKEN.slice(1), TOKEN] },
    { status: "invalid", token: TOKEN },
  ])("says what may be wrong with a link that does not work: %p", (params) => {
    expect(confirmView(params)).toEqual({
      icon: "alert",
      muted: true,
      title: "This link doesn't work",
      body: "It may be copied only in part or come from an older email. If you've already seen “You're on the list” and haven't unsubscribed, you're still on it, and signing up again sends nothing. If not, sign up again to get a new link.",
      action: {
        kind: "link",
        href: "/upgrades",
        label: "Sign up again",
        icon: "bell",
        primary: true,
      },
    });
  });

  it("reads the first value when a parameter repeats", () => {
    expect(confirmView({ status: ["confirmed", "expired"] }).title).toBe("You're on the list");
  });
});

describe("unsubscribeView", () => {
  it("asks before unsubscribing a well-formed token", () => {
    expect(unsubscribeView({ token: TOKEN })).toMatchObject({
      title: "Stop the launch email?",
      action: { kind: "form", endpoint: "/api/updates/unsubscribe", label: "Unsubscribe" },
    });
  });

  it("offers Unsubscribe again with the approved line after an error", () => {
    expect(unsubscribeView({ status: "error", token: TOKEN })).toMatchObject({
      alert: SERVER_ERROR,
      action: { kind: "form", token: TOKEN },
    });
  });

  it("confirms the removal", () => {
    expect(unsubscribeView({ status: "removed" })).toMatchObject({
      title: "You're unsubscribed",
      action: { href: "/", label: "Back to the site" },
    });
  });

  it.each([
    { status: "invalid" },
    { token: TOKEN.slice(1) },
    { token: "" },
    { status: "error" },
    { token: [TOKEN.slice(1), TOKEN] },
    { status: "invalid", token: TOKEN },
  ])("offers an email for a link that does not work, without its code: %p", (params) => {
    expect(unsubscribeView(params)).toEqual({
      icon: "alert",
      muted: true,
      title: "This link doesn't work",
      body: "It may be copied only in part or come from an older email, or your address may already have been removed. Open the link in the newest email again; if you still see this, email me and I'll remove you if you're still on the list.",
      action: {
        kind: "link",
        href: `mailto:${DATA_CONTROLLER.email}?subject=Unsubscribe%20me`,
        label: "Email me",
        icon: "arrow",
        primary: false,
      },
    });
  });
});

describe("a launch update page without a link and without a status", () => {
  it.each([
    [
      confirmView,
      "This page needs the link from the email. If you haven't pressed Confirm yet, open the link in the email again.",
    ],
    [
      unsubscribeView,
      "This page needs the link from the email. If you haven't unsubscribed yet, your address may still be on the list; open the link in the email again.",
    ],
  ])("asks for the link in the email: %p", (view, body) => {
    expect(view({})).toEqual({
      icon: "mail",
      muted: true,
      title: "Open the link in your email again",
      body,
      action: {
        kind: "link",
        href: "/",
        label: "Back to the site",
        icon: "arrow",
        primary: false,
      },
    });
  });
});
