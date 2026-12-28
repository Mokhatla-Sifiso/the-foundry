import { act, render } from "@testing-library/react";
import {
  ACCEPT_ALL,
  DEFAULT_REJECTED,
  parseConsent,
  serializeConsent,
  type ConsentRecord,
} from "@/lib/privacy/consent";

const mockUseConsent = jest.fn();
const gaPageViewSpy = jest.fn();
const beginGaSpy = jest.fn();
const clearGaCookiesSpy = jest.fn();
let mockPathname = "/";

jest.mock("next/script", () => ({
  __esModule: true,
  default: ({ children, src, id }: { children?: React.ReactNode; src?: string; id?: string }) =>
    src ? <script data-testid={id} data-src={src} /> : <script data-testid={id}>{children}</script>,
}));
jest.mock("next/navigation", () => ({ usePathname: () => mockPathname }));
jest.mock("@/components/privacy/ConsentProvider", () => ({
  useConsent: () => mockUseConsent(),
}));
jest.mock("@/lib/analytics/ga", () => ({
  ...jest.requireActual("@/lib/analytics/ga"),
  GA_MEASUREMENT_ID: "G-TEST12345",
  isGaConfigured: () => true,
  gaPageView: (path: string) => gaPageViewSpy(path),
  beginGa: () => beginGaSpy(),
  clearGaCookies: () => clearGaCookiesSpy(),
}));

import { GoogleAnalytics } from "@/components/analytics/GoogleAnalytics";

function record(analytics: boolean): ConsentRecord | null {
  const raw = serializeConsent(analytics ? ACCEPT_ALL : DEFAULT_REJECTED);
  document.cookie = `consent=${raw}; Path=/`;
  return parseConsent(raw);
}

describe("GoogleAnalytics", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    mockPathname = "/";
  });
  afterEach(() => void jest.useRealTimers());

  it("renders no gtag scripts until analytics consent is granted", () => {
    mockUseConsent.mockReturnValue({ record: record(false) });
    const { queryByTestId } = render(<GoogleAnalytics />);
    expect(queryByTestId("ga-src")).toBeNull();
    expect(queryByTestId("ga-init")).toBeNull();
  });

  it("renders no gtag scripts when consent is unresolved", () => {
    mockUseConsent.mockReturnValue({ record: null });
    const { queryByTestId } = render(<GoogleAnalytics />);
    expect(queryByTestId("ga-src")).toBeNull();
  });

  it("loads the gtag loader + init once analytics consent is granted", () => {
    mockUseConsent.mockReturnValue({ record: record(true) });
    const { getByTestId } = render(<GoogleAnalytics nonce="n1" />);
    expect(getByTestId("ga-src").getAttribute("data-src")).toContain(
      "googletagmanager.com/gtag/js?id=G-TEST12345",
    );
    expect(getByTestId("ga-init").textContent).toContain("gtag('config','G-TEST12345'");
  });

  it("begins with the consent, and clears its cookies when that is withdrawn", () => {
    mockUseConsent.mockReturnValue({ record: record(true) });
    const { rerender } = render(<GoogleAnalytics />);
    expect(beginGaSpy).toHaveBeenCalled();
    expect(clearGaCookiesSpy).not.toHaveBeenCalled();
    mockUseConsent.mockReturnValue({ record: record(false) });
    rerender(<GoogleAnalytics />);
    expect(clearGaCookiesSpy).toHaveBeenCalled();
  });

  describe.each(["/updates/confirm", "/updates/unsubscribe"])("and %s", (path) => {
    const visit = (first: string, accepted: boolean): ((next: string, now: boolean) => boolean) => {
      const set = (at: string, analytics: boolean): void => {
        mockPathname = at;
        mockUseConsent.mockReturnValue({ record: record(analytics) });
      };
      set(first, accepted);
      const { container, rerender } = render(<GoogleAnalytics />);
      return (next, now) => {
        set(next, now);
        rerender(<GoogleAnalytics />);
        act(() => void jest.advanceTimersByTime(2000));
        return container.childElementCount > 0;
      };
    };

    it("does not start in a document that began there, on whichever page it goes on", () => {
      const go = visit(path, true);
      const started = [path, "/", "/legal/cookies", path, "/"].map((next) => go(next, true));
      expect(started).toEqual([false, false, false, false, false]);
      expect(gaPageViewSpy).not.toHaveBeenCalled();
      expect(beginGaSpy).not.toHaveBeenCalled();
      expect(clearGaCookiesSpy).not.toHaveBeenCalled();
    });

    it("does not start there when consent is given further on", () => {
      const go = visit(path, false);
      expect([go("/", false), go("/", true), go("/legal/terms", true)]).not.toContain(true);
      expect(gaPageViewSpy).not.toHaveBeenCalled();
    });

    it.each([path, "/"])("clears its cookies when consent is taken back there, on %s", (at) => {
      const go = visit(path, true);
      go(at, true);
      expect(clearGaCookiesSpy).not.toHaveBeenCalled();
      expect(go(at, false)).toBe(false);
      expect(clearGaCookiesSpy).toHaveBeenCalled();
    });

    it("stays out of that page alone in a document that began elsewhere", () => {
      const go = visit("/", true);
      expect(["/", path, "/legal/terms"].map((next) => go(next, true))).toEqual([
        true,
        false,
        true,
      ]);
      expect(gaPageViewSpy.mock.calls).toEqual([["/legal/terms"]]);
      expect(clearGaCookiesSpy).not.toHaveBeenCalled();
    });
  });
});
