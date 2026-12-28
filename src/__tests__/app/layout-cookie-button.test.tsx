jest.mock("framer-motion");
jest.mock("@vercel/speed-insights/next", () => ({ SpeedInsights: () => null }));
jest.mock("next/headers", () => ({ headers: async () => new Headers() }));

import { act, fireEvent, render, screen } from "@testing-library/react";
import RootLayout from "@/app/layout";
import { CONSENT_COOKIE, parseConsent } from "@/lib/privacy/consent";

type Page<Held = React.ReactNode> = React.ReactElement<{ children: Held }>;
const VERSION = "2026-11-11.v5";
const choices = { necessary: true, functional: true, analytics: true };
const open = async (answered: boolean): Promise<void> => {
  const saved = encodeURIComponent(JSON.stringify({ v: VERSION, ts: 1, choices }));
  if (answered) document.cookie = `${CONSENT_COOKIE}=${saved}; Path=/`;
  const root = await RootLayout({ children: <main>The page</main> });
  const [, body] = (root as Page<Page[]>).props.children;
  render(<>{body.props.children}</>);
};
const button = (name: string): HTMLElement => screen.getByRole("button", { name });
const banner = (): HTMLElement | null => screen.queryByRole("dialog");
const follows = (one: HTMLElement, other: HTMLElement | null): boolean =>
  Boolean(other && one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("RootLayout cookie preferences", () => {
  beforeEach(() => {
    global.fetch = jest.fn(async () => ({ ok: true }) as Response);
  });
  afterEach(() => {
    document.cookie = `${CONSENT_COOKIE}=; Max-Age=0; Path=/`;
  });

  it("stand once, after the page and before the banner", async () => {
    await open(false);
    expect(follows(screen.getByText("The page"), button("Cookie preferences"))).toBe(true);
    expect(follows(button("Cookie preferences"), banner())).toBe(true);
  });

  it("open the banner with the answer given before, and take that answer back", async () => {
    await open(true);
    expect(banner()).toBeNull();
    fireEvent.click(button("Cookie preferences"));
    expect(banner()).toBeInTheDocument();
    fireEvent.click(button("Customise"));
    expect(screen.getByRole("checkbox", { name: /analytics/i })).toBeChecked();
    fireEvent.click(button("Back"));
    await act(async () => fireEvent.click(button("Reject non-essential")));
    expect(banner()).toBeNull();
    const [, saved] = new RegExp(`${CONSENT_COOKIE}=([^;]*)`).exec(document.cookie) ?? [];
    expect(parseConsent(saved)).toMatchObject({ v: VERSION, choices: { analytics: false } });
    const [[at, sent]] = jest.mocked(global.fetch).mock.calls;
    expect([at, JSON.parse(String(sent?.body)).action]).toEqual([
      "/api/privacy/consent",
      "withdraw",
    ]);
  });
});
