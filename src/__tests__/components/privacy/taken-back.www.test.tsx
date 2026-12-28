let mockPathname = "/";
let mockConfigured = true;
let mockDrawn: () => void = () => {};
jest.mock("next/script", () => ({
  __esModule: true,
  default: function Script(): null {
    useLayoutEffect(() => mockDrawn(), []);
    return null;
  },
}));
jest.mock("next/navigation", () => ({ usePathname: () => mockPathname }));
jest.mock("@/lib/analytics/ga", () => {
  process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = "G-TEST12345";
  const real = jest.requireActual<typeof import("@/lib/analytics/ga")>("@/lib/analytics/ga");
  return {
    ...real,
    get GA_MEASUREMENT_ID() {
      return mockConfigured ? real.GA_MEASUREMENT_ID : "";
    },
    isGaConfigured: () => mockConfigured && real.isGaConfigured(),
  };
});

import { useLayoutEffect } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { GoogleAnalytics } from "@/components/analytics/GoogleAnalytics";
import { ConsentBanner } from "@/components/privacy/ConsentBanner";
import { ConsentProvider } from "@/components/privacy/ConsentProvider";
import { CookiePreferences } from "@/components/privacy/CookiePreferences";
import { ACCEPT_ALL, DEFAULT_REJECTED, serializeConsent } from "@/lib/privacy/consent";

const STOP = "ga-disable-G-TEST12345";
const ABOVE = "site.example.co.za";
const GOOGLE = ["_ga", "_gid", "_ga_TEST12345"];
const given = jest.fn();
let again: () => void = () => {};

const page = (): React.ReactElement => (
  <ConsentProvider>
    <GoogleAnalytics />
    <CookiePreferences />
    <ConsentBanner />
  </ConsentProvider>
);
const names = (): string[] =>
  document.cookie
    .split("; ")
    .filter(Boolean)
    .map((one) => one.split("=")[0])
    .sort();
const stopped = (): unknown => (window as unknown as Record<string, unknown>)[STOP] ?? false;
const wait = (time: number): Promise<void> =>
  act(async () => void (await jest.advanceTimersByTimeAsync(time)));
const saves = (raw: string): void => void (document.cookie = `consent=${raw}; Path=/; Secure`);
const says = (yes: boolean): void => {
  jest.setSystemTime(Date.now() + 1000);
  saves(serializeConsent(yes ? ACCEPT_ALL : DEFAULT_REJECTED));
};
const forgets = (): void => void (document.cookie = "consent=; Max-Age=0; Path=/");
const presses = async (name: string): Promise<void> => {
  await wait(1000);
  fireEvent.click(screen.getByRole("button", { name }));
  await wait(1000);
};
const answers = async (name: string): Promise<void> => {
  if (!screen.queryByRole("dialog")) await presses("Cookie preferences");
  await presses(name);
};
const NO = "Reject non-essential";
const YES = "Accept all";

const leaves = (): void => {
  cleanup();
  document.body.replaceChildren();
  Reflect.deleteProperty(window, STOP);
  expect(STOP in window).toBe(false);
  given.mockClear();
  mockPathname = "/";
};
const loads = async (): Promise<void> => {
  leaves();
  const container = document.createElement("div");
  container.innerHTML = renderToString(page());
  document.body.append(container);
  const { rerender } = render(page(), { container, hydrate: true });
  again = () => rerender(page());
  await wait(1000);
};
const clicks = async (path: string, after = 3000): Promise<void> => {
  mockPathname = path;
  again();
  await wait(after);
};

describe("An answer to analytics that is changed, on a name with another above it", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    [mockConfigured, mockDrawn] = [true, () => {}];
    global.fetch = jest.fn(async () => ({ ok: true, status: 200 }) as Response);
    window.gtag = given;
    for (const name of GOOGLE) document.cookie = `${name}=old; Path=/; Domain=.${ABOVE}`;
    document.cookie = "_ga_ABOVE=old; Path=/; Domain=.example.co.za";
    document.cookie = "_ga_HERE=old; Path=/";
    document.cookie = `_gallery=1; Path=/; Domain=.${ABOVE}`;
    document.cookie = "signed-in=1; Path=/";
  });
  afterEach(() => {
    jest.restoreAllMocks();
    leaves();
    forgets();
    jest.useRealTimers();
    delete window.gtag;
  });

  it("removes every cookie of Google after a no, and no other", async () => {
    says(true);
    await loads();
    expect(names()).toEqual(expect.arrayContaining([...GOOGLE, "_ga_ABOVE", "_ga_HERE"]));
    const written = jest.spyOn(document, "cookie", "set");
    await answers(NO);
    expect(names()).toEqual(["_gallery", "consent", "signed-in"]);
    const here = written.mock.calls.flat().filter((one) => one.startsWith("_ga_HERE="));
    expect(here.some((one) => !/domain/i.test(one))).toBe(true);
  });

  it.each([
    ["a no", () => says(false)],
    ["no answer", forgets],
    ["an answer to an older question", () => saves(encodeURIComponent('{"v":"1","ts":1}'))],
  ])("removes them at the next visit of somebody with %s saved", async (_what, saved) => {
    saved();
    await loads();
    expect(names().filter((name) => name !== "consent")).toEqual(["_gallery", "signed-in"]);
  });

  it("removes them also when the site has no analytics", async () => {
    mockConfigured = false;
    says(false);
    await loads();
    expect(names()).toEqual(["_gallery", "consent", "signed-in"]);
  });

  it("keeps the cookies of somebody who said yes, also before the page is ready", async () => {
    says(true);
    await loads();
    await clicks("/legal/terms");
    expect(names()).toEqual(expect.arrayContaining(GOOGLE));
  });

  it("counts from the page where somebody says yes", async () => {
    await loads();
    await answers(YES);
    expect(stopped()).toBe(false);
    await clicks("/legal/terms");
    expect(given.mock.calls.map(([word]) => word)).toEqual(["set", "event"]);
  });

  it.each([
    ["a no", () => says(false)],
    ["another yes", () => says(true)],
    ["a no and a yes again", () => (says(false), says(true))],
    ["the answer deleted", forgets],
  ])("stops at once in a tab left open when another tab leaves %s", async (_what, happens) => {
    says(true);
    await loads();
    expect(stopped()).toBe(false);
    happens();
    const atOnce = stopped();
    await clicks("/legal/terms");
    await clicks("/legal/cookies");
    expect([atOnce, given.mock.calls]).toEqual([true, []]);
  });

  it("does not begin under a no that another tab saves while the page is drawn", async () => {
    says(true);
    mockDrawn = () => says(false);
    await loads();
    const atOnce = stopped();
    await clicks("/legal/terms");
    expect([atOnce, given.mock.calls]).toEqual([true, []]);
  });

  it("does not send a page that waited for its title while the answer changed", async () => {
    says(true);
    await loads();
    await clicks("/legal/terms", 100);
    given.mockClear();
    says(false);
    await wait(5000);
    expect(given).not.toHaveBeenCalled();
  });

  it("starts again after a no and a new yes only with a page loaded whole", async () => {
    says(true);
    await loads();
    await answers(NO);
    await answers(YES);
    const after = stopped();
    await clicks("/legal/terms");
    expect([after, given.mock.calls]).toEqual([true, []]);
    await loads();
    expect(stopped()).toBe(false);
    await clicks("/legal/terms");
    expect(given.mock.calls.map(([word]) => word)).toEqual(["set", "event"]);
  });

  it("does not count when the browser does not keep the answer", async () => {
    await loads();
    jest.spyOn(document, "cookie", "set").mockImplementation(() => {});
    await answers(YES);
    const after = stopped();
    await clicks("/legal/terms");
    expect([after, given.mock.calls]).toEqual([true, []]);
  });

  it("shows the answer given last, in whichever tab", async () => {
    says(true);
    await loads();
    await answers(YES);
    says(false);
    await presses("Cookie preferences");
    await presses("Customise");
    expect(screen.getByRole("checkbox", { name: /Analytics/ })).not.toBeChecked();
  });
});
