import { render } from "@testing-library/react";
import type { ConsentRecord } from "@/lib/privacy/consent";

const mockUseConsent = jest.fn();
const gaPageViewSpy = jest.fn();
const setGaDisabledSpy = jest.fn();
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
  GA_MEASUREMENT_ID: "G-TEST12345",
  isGaConfigured: () => true,
  gaPageView: (path: string) => gaPageViewSpy(path),
  setGaDisabled: (v: boolean) => setGaDisabledSpy(v),
  clearGaCookies: () => clearGaCookiesSpy(),
}));

import { GoogleAnalytics } from "@/components/analytics/GoogleAnalytics";

function record(analytics: boolean): ConsentRecord {
  return { v: "1", ts: 0, choices: { necessary: true, functional: false, analytics } };
}

describe("GoogleAnalytics", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPathname = "/";
    window.history.replaceState(null, "", "/");
    delete window.dataLayer;
  });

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

  it("skips the first view but tracks subsequent client navigations", () => {
    mockUseConsent.mockReturnValue({ record: record(true) });
    const { rerender } = render(<GoogleAnalytics />);
    expect(gaPageViewSpy).not.toHaveBeenCalled();
    mockPathname = "/legal/cookies";
    rerender(<GoogleAnalytics />);
    expect(gaPageViewSpy).toHaveBeenCalledWith("/legal/cookies");
  });

  it("disables GA and clears its cookies when consent is withdrawn", () => {
    mockUseConsent.mockReturnValue({ record: record(true) });
    const { rerender } = render(<GoogleAnalytics />);
    mockUseConsent.mockReturnValue({ record: record(false) });
    rerender(<GoogleAnalytics />);
    expect(setGaDisabledSpy).toHaveBeenCalledWith(true);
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
        return container.childElementCount > 0;
      };
    };

    it("does not start in a document that began there, on whichever page it goes on", () => {
      const go = visit(path, true);
      const started = [path, "/", "/legal/cookies", path, "/"].map((next) => go(next, true));
      expect(started).toEqual([false, false, false, false, false]);
      expect(gaPageViewSpy).not.toHaveBeenCalled();
      expect(setGaDisabledSpy).not.toHaveBeenCalledWith(true);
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
      expect(go(at, false)).toBe(false);
      expect(setGaDisabledSpy).toHaveBeenLastCalledWith(true);
      expect(clearGaCookiesSpy).toHaveBeenCalledTimes(1);
    });

    it("stays out of that page alone in a document that began elsewhere", () => {
      const go = visit("/", true);
      expect(["/", path, "/legal/terms"].map((next) => go(next, true))).toEqual([
        true,
        false,
        true,
      ]);
      expect(gaPageViewSpy.mock.calls).toEqual([["/legal/terms"]]);
      expect(setGaDisabledSpy).not.toHaveBeenCalledWith(true);
      expect(clearGaCookiesSpy).not.toHaveBeenCalled();
    });
  });

  it("hands over the path alone after a click", () => {
    mockUseConsent.mockReturnValue({ record: record(true) });
    const { rerender } = render(<GoogleAnalytics />);
    window.history.replaceState(null, "", "/legal/cookies?word=x1#x2");
    mockPathname = "/legal/cookies";
    rerender(<GoogleAnalytics />);
    expect(gaPageViewSpy.mock.calls).toEqual([["/legal/cookies"]]);
  });

  it.each([
    ["https://site.example/a/b?word=x3#x4", "https://site.example/a/b"],
    ["http://localhost/a/b?word=x3#x4", "http://localhost/a/b"],
    ["", ""],
  ])("starts with the origin and path of the page and of the one before: %j", (before, named) => {
    mockUseConsent.mockReturnValue({ record: record(true) });
    window.history.replaceState(null, "", "/legal/terms?word=x1#x2");
    jest.spyOn(document, "referrer", "get").mockReturnValue(before);
    const { getByTestId } = render(<GoogleAnalytics />);
    const script = document.createElement("script");
    script.textContent = getByTestId("ga-init").textContent;
    document.body.append(script);
    script.remove();
    const sent = (window.dataLayer ?? []).map((one) => Array.from(one as ArrayLike<unknown>));
    expect(sent.map(([word]) => word)).toEqual(["js", "config"]);
    const [, id, settings] = sent[1];
    expect(id).toBe("G-TEST12345");
    expect(settings).toEqual({
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      page_location: "http://localhost/legal/terms",
      page_referrer: named,
    });
  });
});
