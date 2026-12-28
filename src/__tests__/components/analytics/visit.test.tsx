let mockPathname = "/";
let mockAccepted = true;
jest.mock("next/script", () => ({
  __esModule: true,
  default: ({ children, id }: React.PropsWithChildren<{ id: string }>) => (
    <script data-testid={id}>{children}</script>
  ),
}));
jest.mock("next/navigation", () => ({ usePathname: () => mockPathname }));
jest.mock("@/components/privacy/ConsentProvider", () => ({
  useConsent: () => ({
    record: {
      v: "1",
      ts: 0,
      choices: { necessary: true, functional: false, analytics: mockAccepted },
    },
  }),
}));
jest.mock("@/lib/analytics/ga", () => {
  process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = "G-TEST12345";
  return jest.requireActual("@/lib/analytics/ga");
});

import { act, render } from "@testing-library/react";
import { GoogleAnalytics } from "@/components/analytics/GoogleAnalytics";
import { ACCEPT_ALL, DEFAULT_REJECTED, serializeConsent } from "@/lib/privacy/consent";

const HERE = "http://localhost";
const [YES, NO] = [ACCEPT_ALL, DEFAULT_REJECTED].map(serializeConsent);
const answers = (raw: string): void => {
  mockAccepted = raw === YES;
  document.cookie = `consent=${raw}; Path=/`;
};
const given = (): unknown[][] =>
  (window.dataLayer ?? []).map((one) => Array.from(one as ArrayLike<unknown>));
const words = (): unknown[] => given().map(([word]) => word);
const views = (): unknown[] =>
  given().flatMap(([word, , sent]) => (word === "event" ? [sent] : []));
const wait = (time: number): Promise<void> =>
  act(async () => void (await jest.advanceTimersByTimeAsync(time)));

describe("What a visit of several pages gives to the analytics", () => {
  let again: () => void;
  const goes = async (path: string, title?: string, after = 0): Promise<void> => {
    window.history.pushState(null, "", `${path}?word=x1#x2`);
    mockPathname = path;
    again();
    await wait(after);
    if (title) document.title = title;
  };

  const begins = async (before: string): Promise<void> => {
    jest.spyOn(document, "referrer", "get").mockReturnValue(before);
    [mockPathname, document.title] = ["/", "Home"];
    answers(YES);
    window.history.replaceState(null, "", "/?word=x1#x2");
    delete window.dataLayer;
    const { getByTestId, rerender } = render(<GoogleAnalytics />);
    again = () => rerender(<GoogleAnalytics />);
    const script = document.createElement("script");
    script.textContent = getByTestId("ga-init").textContent;
    document.body.append(script);
    script.remove();
    await wait(2000);
  };
  beforeEach(() => void jest.useFakeTimers());
  afterEach(() => {
    expect(JSON.stringify(given())).not.toMatch(/x[1-4]/);
    jest.useRealTimers();
    jest.restoreAllMocks();
    window.history.replaceState(null, "", "/");
  });

  it.each([
    ["https://other.example/a?word=x3#x4", "https://other.example/a"],
    [`${HERE}/a?word=x3#x4`, `${HERE}/a`],
    ["", ""],
  ])("names the first page and the one before it: %j", async (before, named) => {
    await begins(before);
    expect(words()).toEqual(["js", "set", "config"]);
    expect(given()[1]).toEqual(["set", { page_location: `${HERE}/`, page_referrer: named }]);
    expect(given()[2]).toEqual([
      "config",
      "G-TEST12345",
      { allow_google_signals: false, allow_ad_personalization_signals: false },
    ]);
  });

  it.each([0, 100, 450])(
    "sends the new title when it comes %i ms after the click",
    async (time) => {
      await begins("");
      await goes("/legal/terms");
      expect(given()[3]).toEqual([
        "set",
        { page_location: `${HERE}/legal/terms`, page_referrer: `${HERE}/` },
      ]);
      expect(views()).toEqual([]);
      await wait(time);
      const title = document.createElement("title");
      title.textContent = "Terms";
      document.querySelector("title")?.replaceWith(title);
      await wait(2000);
      expect(words().slice(3)).toEqual(["set", "event"]);
      expect(views()).toEqual([
        expect.objectContaining({
          page_path: "/legal/terms",
          page_location: `${HERE}/legal/terms`,
          page_title: "Terms",
        }),
      ]);
    },
  );

  it("sends the title that comes together with the click", async () => {
    await begins("");
    document.title = "Terms";
    await goes("/legal/terms");
    await wait(2000);
    expect(views()).toEqual([expect.objectContaining({ page_title: "Terms" })]);
  });

  it("sends the view within two seconds when the title stays, and sends it once", async () => {
    await begins("");
    await goes("/legal/terms");
    await wait(2000);
    document.title = "Later";
    await wait(5000);
    expect(views()).toEqual([
      expect.objectContaining({ page_path: "/legal/terms", page_title: "Home" }),
    ]);
  });

  it("names every page by its own address when the visitor goes on at once", async () => {
    await begins("");
    await goes("/legal/terms");
    await wait(100);
    await goes("/legal/cookies", "Cookies", 100);
    await wait(5000);
    for (const view of views() as Record<string, string>[])
      expect(view.page_location).toBe(`${HERE}${view.page_path}`);
    expect(views().at(-1)).toMatchObject({ page_path: "/legal/cookies", page_title: "Cookies" });
    expect(
      given()
        .filter(([word]) => word === "set")
        .at(-1),
    ).toEqual([
      "set",
      { page_location: `${HERE}/legal/cookies`, page_referrer: `${HERE}/legal/terms` },
    ]);
  });

  it("sends nothing more once consent is taken back", async () => {
    await begins("");
    await goes("/legal/terms");
    const before = given().length;
    answers(NO);
    again();
    document.title = "Terms";
    await wait(5000);
    await goes("/legal/cookies", "Cookies");
    await wait(5000);
    expect(given()).toHaveLength(before);
  });

  it.each(["/updates/confirm", "/updates/unsubscribe"])(
    "gives nothing of %s, and names it as the page before the next",
    async (path) => {
      await begins("");
      await goes("/legal/terms");
      const before = given().length;
      await goes(path, "Confirm");
      await wait(5000);
      expect(given()).toHaveLength(before);
      await goes("/legal/cookies", "Cookies");
      await wait(5000);
      expect(given().slice(before)).toEqual([
        ["set", { page_location: `${HERE}/legal/cookies`, page_referrer: `${HERE}${path}` }],
        [
          "event",
          "page_view",
          expect.objectContaining({ page_path: "/legal/cookies", page_title: "Cookies" }),
        ],
      ]);
    },
  );
});
