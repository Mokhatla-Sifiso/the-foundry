import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ACCESS_COOKIE, ACCESS_VALUE } from "../src/lib/gate/access";

interface SitePage {
  readonly name: string;
  readonly path: string;
  readonly heading: string;
  readonly visitor: "new" | "let in";
}

const PAGES: ReadonlyArray<SitePage> = [
  { name: "gate", path: "/", heading: "Upgrades in progress", visitor: "new" },
  { name: "front", path: "/", heading: "Turning ideas into digital realities.", visitor: "let in" },
  {
    name: "guest",
    path: "/guest",
    heading: "Request what you need, granted for 24 hours.",
    visitor: "let in",
  },
  {
    name: "recruiter",
    path: "/recruiter",
    heading: "Download my CV, for verified recruiters.",
    visitor: "let in",
  },
  {
    name: "executive",
    path: "/executive",
    heading: "A closer look, on your terms.",
    visitor: "let in",
  },
  { name: "privacy", path: "/legal/privacy", heading: "Privacy Policy", visitor: "new" },
  { name: "cookies", path: "/legal/cookies", heading: "Cookie Policy", visitor: "new" },
  { name: "terms", path: "/legal/terms", heading: "Recruiter Terms", visitor: "new" },
];

interface LeftOut {
  readonly pages: ReadonlyArray<string>;
  readonly rule: string;
  readonly element: string;
}

const EVERY_PAGE = PAGES.map((sitePage) => sitePage.name);

const LEFT_OUT: ReadonlyArray<LeftOut> = [
  { pages: EVERY_PAGE, rule: "color-contrast", element: ".consent-copy p, .consent-copy strong" },
  { pages: ["guest", "recruiter", "executive"], rule: "color-contrast", element: ".eyebrow" },
  { pages: ["front"], rule: "color-contrast", element: ".svc-card .num" },
  { pages: ["front"], rule: "color-contrast", element: ".foot-sub" },
  { pages: ["front"], rule: "link-name", element: "a.pill-light" },
  { pages: ["cookies"], rule: "scrollable-region-focusable", element: ".legal-body table" },
];

const webkitLinkTab = "Alt+Tab";

async function letIn(page: Page): Promise<void> {
  const { baseURL = "" } = test.info().project.use;
  await page.context().addCookies([{ name: ACCESS_COOKIE, value: ACCESS_VALUE, url: baseURL }]);
  await page.addInitScript(
    ([name, value]) => window.sessionStorage.setItem(name, value),
    [ACCESS_COOKIE, ACCESS_VALUE],
  );
}

async function open(page: Page, sitePage: SitePage): Promise<string[]> {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/_vercel/speed-insights/script.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: "" }),
  );
  if (sitePage.visitor === "let in") await letIn(page);

  const response = await page.goto(sitePage.path);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: sitePage.heading })).toBeVisible();
  await expect(page.locator("#loader")).toHaveClass(/hide/);
  await expect(page.getByRole("dialog", { name: "Your privacy" })).toHaveCSS("opacity", "1");
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .filter((a) => a.timeline === document.timeline && a.playState === "running")
      .every((a) => a.effect?.getTiming().iterations === Infinity),
  );
  return errors;
}

async function seriousFaults(page: Page, pageName: string): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  const faults: string[] = [];
  for (const { id, nodes } of serious) {
    const leftOut = LEFT_OUT.filter((f) => f.rule === id && f.pages.includes(pageName))
      .map((f) => f.element)
      .join(", ");
    for (const node of nodes) {
      const target = node.target.join(" ");
      const isLeftOut =
        leftOut !== "" &&
        (await page
          .locator(target)
          .first()
          .evaluate((element, selector) => element.matches(selector), leftOut));
      if (!isLeftOut) faults.push(`${id}: ${target}`);
    }
  }
  return faults;
}

for (const sitePage of PAGES) {
  test.describe(sitePage.name, () => {
    test("opens without a console error or a serious accessibility fault", async ({ page }) => {
      const errors = await open(page, sitePage);
      expect(await seriousFaults(page, sitePage.name)).toEqual([]);
      expect(errors).toEqual([]);
    });

    test("shows where the keyboard is at its first stops", async ({ page, browserName }) => {
      await open(page, sitePage);
      const tab = browserName === "webkit" ? webkitLinkTab : "Tab";
      const stops = new Set<string>();
      for (let step = 0; step < 3; step += 1) {
        await page.keyboard.press(tab);
        const focused = page.locator(":focus");
        await expect(focused).toBeInViewport();
        await expect(focused).not.toHaveCSS("outline-style", "none");
        stops.add(await focused.evaluate((element) => element.outerHTML));
      }
      expect(stops.size).toBe(3);
    });
  });
}
