jest.mock("framer-motion");
jest.mock("@vercel/speed-insights/next", () => ({ SpeedInsights: () => null }));
jest.mock("next/headers", () => ({ headers: async () => new Headers() }));

import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import RootLayout from "@/app/layout";
import { Footer } from "@/components/sections/Footer";

const GLOBAL = "src/app/globals.css";
const EVERY_PAGE = [GLOBAL, "src/components/privacy/consent.css"];
let sheets: CSSRule[] = [];
let width = 1440;

function open(files: string[], theme: string, wide = 1440): void {
  document.documentElement.setAttribute("data-theme", theme);
  width = wide;
  sheets = files.flatMap((file) => {
    const style = document.createElement("style");
    style.textContent = readFileSync(file, "utf8").replace(
      /@(import|variant)[^;]*;|@(theme|property)[^}]*}/g,
      "",
    );
    document.head.append(style);
    const rules = [...(style.sheet?.cssRules ?? [])];
    style.remove();
    return rules;
  });
}
const applies = (query: string): boolean =>
  query.split(",").some((part) =>
    (part.match(/\([^)]*\)/g) ?? ["none"]).every((one) => {
      const [, kind = "", size] =
        /^\((max-width:|min-width:|width\s*[<>]=?)\s*([\d.]+)px\)$/.exec(one) ?? [];
      if (/^max|<=/.test(kind)) return width <= Number(size);
      if (/^min|>=/.test(kind)) return width >= Number(size);
      return kind.includes("<") ? width < Number(size) : kind !== "" && width > Number(size);
    }),
  );
const styles = (rules: CSSRule[]): CSSStyleRule[] =>
  rules.flatMap((rule) => {
    if ("selectorText" in rule) return [rule as CSSStyleRule];
    const { media, cssRules } = rule as CSSMediaRule;
    return !media || applies(media.mediaText) ? styles([...(cssRules ?? [])]) : [];
  });
const count = (text: string, what: RegExp): number => (text.match(what) ?? []).length;
const weight = (selector: string): number =>
  count(selector, /#[\w-]+/g) * 1e4 +
  count(selector, /\.[\w-]+|\[[^\]]*\]|:[\w-]+/g) * 100 +
  count(selector, /(^|[\s>+~(])[a-z][\w-]*/g);
function own(el: Element, name: string): string {
  let found = { value: "", rank: -1 };
  const take = (style: CSSStyleDeclaration, rank: number): void => {
    const value = style.getPropertyValue(name).trim();
    const full = rank + (style.getPropertyPriority(name) ? 1e8 : 0);
    if (value && full >= found.rank) found = { value, rank: full };
  };
  for (const { selectorText, style } of styles(sheets))
    for (const one of selectorText.split(/,(?![^(]*\))/).map((text) => text.trim()))
      if (!one.includes("::") && el.matches(one)) take(style, weight(one));
  take((el as HTMLElement).style, 1e6);
  return found.value;
}
function inherited(el: Element | null, name: string): string {
  return el ? own(el, name) || inherited(el.parentElement, name) : "";
}
function seen(el: Element | null): boolean {
  if (!el) return true;
  const [display, visibility, opacity, fill] = [
    "display",
    "visibility",
    "opacity",
    "-webkit-text-fill-color",
  ].map((name) => own(el, name));
  const shown = display !== "none" && !/hidden|collapse/.test(visibility);
  return shown && Number(opacity || 1) === 1 && !fill && seen(el.parentElement);
}
function value(el: Element, name: string, from = own): string {
  let text = from(el, name);
  for (let left = 5; left > 0; left -= 1)
    text = text.replace(
      /var\((--[\w-]+)(?:,\s*((?:[^()]|\([^()]*\))*))?\)/g,
      (_all, key: string, other = "") => inherited(el, key) || other,
    );
  return text.toLowerCase();
}
type Paint = [number, number, number, number];
const HEX = /^#[\da-f]{6}$/;
const PAINT =
  /color-mix\(in oklab, (#[\da-f]{6}) (\d+)%, transparent\)|rgba?\([^)]*\)|#[\da-f]{6}|transparent/g;
const hex = (text: string, alpha = 1): Paint => [
  parseInt(text.slice(1, 3), 16),
  parseInt(text.slice(3, 5), 16),
  parseInt(text.slice(5, 7), 16),
  alpha,
];
function paints(text: string): Paint[] {
  if (/^(|none)$/.test(text)) return [];
  const found = [...text.matchAll(PAINT)].map(([all, mixed, share]): Paint => {
    if (mixed) return hex(mixed, Number(share) / 100);
    if (all === "transparent") return [0, 0, 0, 0];
    if (HEX.test(all)) return hex(all);
    const [r, g, b, alpha = 1] = (all.match(/[\d.]+/g) ?? []).map(Number);
    return [r, g, b, alpha];
  });
  if (!found.length) throw new Error(`no colour read in ${text}`);
  return found;
}
function grounds(el: Element | null): Paint[] {
  if (!el) return [[255, 255, 255, 1]];
  return ["background", "background-color", "background-image"].reduce((under, name) => {
    const over = paints(value(el, name));
    const laid = under.flatMap((low) =>
      over.map(([r, g, b, a]): Paint => {
        const [x, y, z] = [r, g, b].map((part, at) => part * a + low[at] * (1 - a));
        return [x, y, z, 1];
      }),
    );
    return laid.length ? laid : under;
  }, grounds(el.parentElement));
}
function light(paint: Paint): number {
  const [r, g, b] = paint.map((part) =>
    part / 255 <= 0.04045 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(el: Element, on: Element = el): number {
  expect(seen(el)).toBe(true);
  const text = value(el, "color", inherited);
  expect(text).toMatch(HEX);
  const own = light(hex(text));
  const all = grounds(on).map((ground) => [own, light(ground)].sort((a, b) => a - b));
  return Math.min(...all.map(([low, high]) => (high + 0.05) / (low + 0.05)));
}
type Page<Held = React.ReactNode> = React.ReactElement<{ children: Held }>;
const THEMES = ["light", "dark"];
const WIDTHS = [320, 390, 1440];
const layout = async (page: React.ReactElement): Promise<void> => {
  const root = await RootLayout({ children: page });
  const [, body] = (root as Page<Page[]>).props.children;
  render(<>{body.props.children}</>);
};
const ways = (): HTMLElement[] => screen.getAllByRole("button", { name: "Cookie preferences" });
const rings = (el: Element): string[] =>
  styles(sheets)
    .filter(({ selectorText }) =>
      selectorText
        .split(/,(?![^(]*\))/)
        .filter((one) => !/::|:not\(:focus/.test(one))
        .some((one) => el.matches(one.replace(/:focus(-visible|-within)?/g, ":not(none)"))),
    )
    .flatMap(({ style }) =>
      ["", "-style", "-width", "-color"].map((name) => style.getPropertyValue(`outline${name}`)),
    );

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
