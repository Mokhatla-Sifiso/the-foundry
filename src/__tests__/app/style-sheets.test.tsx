jest.mock("framer-motion");
jest.mock("@vercel/speed-insights/next", () => ({ SpeedInsights: () => null }));
jest.mock("@/hooks/useTapeScene", () => ({
  ...jest.requireActual("@/hooks/useTapeScene"),
  useTapeScene: () => null,
}));
jest.mock("next/headers", () => ({ headers: async () => new Headers() }));

import { readFileSync } from "node:fs";
import { render, screen, within } from "@testing-library/react";
import RootLayout from "@/app/layout";
import { Footer } from "@/components/sections/Footer";
import { StatusPage } from "@/components/upgrades/StatusPage";
import { UpgradesGate } from "@/components/upgrades/UpgradesGate";
import { unsubscribeView } from "@/lib/updates/pages";
import { contrast, grounds, open, own, rings, seen, value } from "@/test-support/style-sheets";

const GLOBAL = "src/app/globals.css";
const EVERY_PAGE = [GLOBAL, "src/components/privacy/consent.css"];

type Page<Held = React.ReactNode> = React.ReactElement<{ children: Held }>;
const THEMES = ["light", "dark"];
const WIDTHS = [320, 390, 1440];
const layout = async (page: React.ReactElement): Promise<void> => {
  const root = await RootLayout({ children: page });
  const [, body] = (root as Page<Page[]>).props.children;
  render(<>{body.props.children}</>);
};
const ways = (): HTMLElement[] => screen.getAllByRole("button", { name: "Cookie preferences" });

describe("The style sheet of every page", () => {
  it.each(THEMES)("shows the cookie button readable and 44 high or more, %s", async (theme) => {
    await layout(<main />);
    for (const wide of WIDTHS) {
      open(EVERY_PAGE, theme, wide);
      const [button, ...more] = ways();
      expect(more).toEqual([]);
      expect(contrast(button)).toBeGreaterThanOrEqual(4.5);
      const high = ["height", "min-height"].map((name) => parseFloat(own(button, name)) || 0);
      expect(Math.max(...high)).toBeGreaterThanOrEqual(44);
      expect(rings(button)).not.toContainEqual(expect.stringMatching(/^(none|0)|transparent/));
      for (let el: HTMLElement | null = button; el; el = el.parentElement)
        expect(own(el, "position")).not.toMatch(/fixed|absolute|sticky/);
    }
  });

  it.each(THEMES)("shows one cookie button where the page has its footer, %s", async (theme) => {
    await layout(<Footer />);
    for (const wide of WIDTHS) {
      open(EVERY_PAGE, theme, wide);
      expect(ways().map((button) => [Boolean(button.closest(".foot")), seen(button)])).toEqual([
        [true, true],
        [false, false],
      ]);
    }
  });
});

describe("The style sheets of the launch pages", () => {
  const LAUNCH = "src/components/upgrades/";
  const loads = (part: string): string[] =>
    [...readFileSync(`${LAUNCH}${part}.tsx`, "utf8").matchAll(/^import "\.\/(.+\.css)";$/gm)].map(
      ([, name]) => `${LAUNCH}${name}`,
    );
  const pages = THEMES.flatMap((theme) => [
    { theme, part: "UpgradesGate", page: <UpgradesGate /> },
    { theme, part: "StatusPage", page: <StatusPage view={unsubscribeView({})} /> },
  ]);

  it.each(pages)(
    "set the cookie button readable on the ground of the page, $part, $theme",
    async ({ theme, part, page }) => {
      await layout(page);
      for (const wide of WIDTHS) {
        open([...EVERY_PAGE, ...loads(part)], theme, wide);
        const [button] = ways();
        const root = document.querySelector(".ug-root") as HTMLElement;
        expect(value(root, "background")).toMatch(/^#/);
        for (const place of [root, within(root).getByRole("heading", { level: 1 })])
          expect(grounds(button)).toEqual(grounds(place));
        expect(contrast(button)).toBeGreaterThanOrEqual(4.5);
      }
    },
  );
});
