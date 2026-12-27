import { RATE_LIMITED, SERVER_ERROR } from "./messages";
import { parseToken } from "./validation";

export interface StatusView {
  title: string;
  body: string;
  icon: "mail" | "check" | "alert";
  muted: boolean;
  alert?: string;
  action: StatusAction;
}

export type StatusAction =
  | Readonly<{
      kind: "form";
      endpoint: string;
      token: string;
      label: string;
      icon: "check" | "close";
    }>
  | Readonly<{
      kind: "link";
      href: string;
      label: string;
      icon: "arrow" | "bell";
      primary: boolean;
    }>;

type Params = Readonly<Record<string, string | string[] | undefined>>;

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const BACK: StatusAction = {
  kind: "link",
  href: "/",
  label: "Back to the site",
  icon: "arrow",
  primary: false,
};
const SIGN_UP_AGAIN: StatusAction = {
  kind: "link",
  href: "/upgrades",
  label: "Sign up again",
  icon: "bell",
  primary: true,
};

const openedWithoutLink = (params: Params): boolean =>
  params.token === undefined && params.status === undefined;

function askForLink(ifNotDone: string): StatusView {
  return {
    icon: "mail",
    muted: true,
    title: "Open the link in your email again",
    body: `This page needs the link from the email. ${ifNotDone}`,
    action: BACK,
  };
}

function retryAlert(status: string | undefined): string | undefined {
  if (status === "limited") return RATE_LIMITED;
  if (status === "error") return SERVER_ERROR;
  return undefined;
}

export function confirmView(params: Params): StatusView {
  if (openedWithoutLink(params)) {
    return askForLink("If you haven't pressed Confirm yet, open the link in the email again.");
  }
  const status = first(params.status);
  const token = parseToken(first(params.token));
  if (status === "confirmed") {
    return {
      icon: "check",
      muted: false,
      title: "You're on the list",
      body: "You'll get one email when the new version is live. It has an unsubscribe link, and your address is deleted once it's sent.",
      action: BACK,
    };
  }
  if (status === "expired") {
    return {
      icon: "alert",
      muted: true,
      title: "This link has expired",
      body: "Confirmation links last 48 hours. Sign up again and I'll send a fresh one.",
      action: SIGN_UP_AGAIN,
    };
  }
  if (status === "invalid" || !token) {
    return {
      icon: "alert",
      muted: true,
      title: "This link doesn't work",
      body: "It may have been used already, or copied only in part. Sign up again to get a new one.",
      action: SIGN_UP_AGAIN,
    };
  }
  return {
    icon: "mail",
    muted: false,
    title: "Confirm your email",
    body: "Confirm, and I'll email you once when the new version of this portfolio is live.",
    alert: retryAlert(status),
    action: {
      kind: "form",
      endpoint: "/api/updates/confirm",
      token,
      label: "Confirm",
      icon: "check",
    },
  };
}

export function unsubscribeView(params: Params): StatusView {
  if (openedWithoutLink(params)) {
    return askForLink(
      "If you haven't unsubscribed yet, your address may still be on the list; open the link in the email again.",
    );
  }
  const status = first(params.status);
  const token = parseToken(first(params.token));
  if (status === "removed") {
    return {
      icon: "check",
      muted: false,
      title: "You're unsubscribed",
      body: "Your address has been deleted. You won't get the launch email.",
      action: BACK,
    };
  }
  if (status === "invalid" || !token) {
    return {
      icon: "alert",
      muted: true,
      title: "This link doesn't work",
      body: "Your address may already have been removed. Nothing else is needed.",
      action: BACK,
    };
  }
  return {
    icon: "mail",
    muted: true,
    title: "Stop the launch email?",
    body: "Your address is deleted straight away and isn't used again.",
    alert: retryAlert(status),
    action: {
      kind: "form",
      endpoint: "/api/updates/unsubscribe",
      token,
      label: "Unsubscribe",
      icon: "close",
    },
  };
}
