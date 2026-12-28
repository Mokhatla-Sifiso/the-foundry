jest.mock("framer-motion");
import { render, screen, within } from "@testing-library/react";
import { HTTPAccessErrorFallback } from "next/dist/client/components/http-access-fallback/error-fallback";
import CookiesPage from "@/app/legal/cookies/page";
import PrivacyPage from "@/app/legal/privacy/page";
import TermsPage from "@/app/legal/terms/page";
import { AgreementChecks } from "@/components/access/AgreementChecks";
import { IconCheck } from "@/components/primitives/icons";
import { ConsentBanner } from "@/components/privacy/ConsentBanner";
import { ConsentProvider } from "@/components/privacy/ConsentProvider";
import { CookiePreferences } from "@/components/privacy/CookiePreferences";
import { Approved } from "@/components/recruiter/Approved";
import { Field } from "@/components/recruiter/Field";
import { Otp } from "@/components/recruiter/Otp";
import { TopBar } from "@/components/recruiter/TopBar";
import { Footer } from "@/components/sections/Footer";
import { contrast, open, own, point, seen, value } from "@/test-support/style-sheets";

const GLOBAL = "src/app/globals.css";
const RECRUITER = [GLOBAL, "src/app/recruiter/recruiter.css", "src/components/privacy/consent.css"];
const LEGAL = [GLOBAL, "src/components/legal/legal.css"];
const ACCOUNT = { name: "Ada Made-Up", email: "ada@firm.invalid", company: "Firm", role: "Lead" };
const none = (): void => undefined;

const inCard = (part: React.ReactElement): void => {
  render(<div className="card">{part}</div>);
};
const approved = <Approved account={{ ...ACCOUNT, url: "", verifiedAt: 1 }} onSignOut={none} />;
const THEMES = ["light", "dark"];

describe("The style sheet of the recruiter pages", () => {
  it.each(THEMES)("sets the tick beside the words at 14 by 14, %s", (theme) => {
    inCard(approved);
    for (const wide of [320, 390, 1440]) {
      open(RECRUITER, theme, wide);
      const tick = screen.getByText("Verified recruiter").querySelector("svg") as SVGElement;
      expect(seen(tick)).toBe(true);
      expect([value(tick, "width"), value(tick, "height")]).toEqual(["14px", "14px"]);
    }
  });

  it.each(THEMES)("sets its small words readable on what is behind them, %s", (theme) => {
    open(RECRUITER, theme);
    const email = { name: "email", label: "Email", value: "", onChange: none, icon: <IconCheck /> };
    const checks = { acceptedTerms: false, acceptedPrivacy: false, onTermsChange: none };
    inCard(
      <>
        {approved}
        <Field {...email} error="Warning one" />
        <AgreementChecks {...checks} onPrivacyChange={none} error="Warning two" />
        <Otp email={ACCOUNT.email} onVerify={none} onResend={none} error="Warning three" />
      </>,
    );
    render(
      <ConsentProvider>
        <ConsentBanner />
      </ConsentProvider>,
    );
    const pill = screen.getByText("Verified recruiter");
    const warnings = [screen.getByText("Delete my account"), ...screen.getAllByText(/^Warning/)];
    const links = ["Resend", "Not you? Sign out", "Export my data (JSON)"].map((words) =>
      screen.getByText(words),
    );
    const policies = [...document.querySelectorAll(".consent-check a, .consent-copy a")];
    expect(policies).toHaveLength(4);
    const grey = [/^Manage your data/, /^Under GDPR/, /^The buttons below/].map((words) =>
      screen.getByText(words),
    );
    const tick = pill.querySelector("svg") as SVGElement;
    const field = screen.getByLabelText("Email");
    const read = [
      ...[pill, tick, ...warnings, ...links, ...policies, ...grey].map((el) => [
        el.textContent,
        contrast(el),
      ]),
      ...warnings.map((el) => [`${el.textContent}, on a field`, contrast(el, field)]),
    ];
    expect(read.filter(([, ratio]) => Number(ratio) < 4.5)).toEqual([]);
  });
});

describe("The way back in the header", () => {
  const parts = (
    wide: number,
  ): { link: HTMLElement; shown: boolean; at: (n: string) => string } => {
    open(RECRUITER, "light", wide);
    render(<TopBar />);
    const link = document.querySelector(".top-actions a") as HTMLElement;
    const text = [link, ...link.querySelectorAll<HTMLElement>("*")].find((el) =>
      [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent?.trim()),
    );
    const hidden = (el: HTMLElement): boolean =>
      own(el, "display") === "none" ||
      /^0(px)?$/.test(own(el, "font-size")) ||
      (own(el, "width") === "1px" && own(el, "overflow") === "hidden");
    let shown = Boolean(text);
    for (let el = text; el && link.contains(el); el = el.parentElement as HTMLElement)
      if (hidden(el)) shown = false;
    for (const el of link.querySelectorAll<HTMLElement>("*"))
      if (own(el, "display") === "none") el.style.display = "none";
    return { link, shown, at: (name) => own(link, name) };
  };

  const showsItsArrow = (link: HTMLElement): void => {
    const arrow = link.querySelector("svg") as SVGElement;
    expect(seen(arrow)).toBe(true);
    const size = own(arrow, "width");
    expect([size, own(arrow, "height")]).toEqual([expect.stringMatching(/^[1-9][\d.]*px$/), size]);
    expect(parseFloat(size)).toBeLessThanOrEqual(24);
  };

  it.each([320, 360, 374])(
    "is a round arrow of 44 by 44 that keeps its name, at %i wide",
    (wide) => {
      const { link, shown, at } = parts(wide);
      expect(link).toHaveAccessibleName("Back to site");
      expect(shown).toBe(false);
      expect([at("width"), at("height"), at("padding")]).toEqual([
        "44px",
        "44px",
        expect.stringMatching(/^(0(px)? ?)+$/),
      ]);
      expect(at("border-radius") === "50%" || parseFloat(at("border-radius")) >= 22).toBe(true);
      expect(["justify-content", "place-items", "place-content"].map(at)).toContain("center");
      showsItsArrow(link);
    },
  );

  it.each([375, 390, 1440])("shows its words and its arrow at %i wide", (wide) => {
    const { link, shown, at } = parts(wide);
    expect(link).toHaveAccessibleName("Back to site");
    expect([shown, seen(link)]).toEqual([true, true]);
    expect([at("width"), at("height"), at("padding")]).toEqual(["", "44px", "0 18px"]);
    showsItsArrow(link);
  });
});

describe("The style sheet of the legal pages", () => {
  it.each(THEMES)(
    "sets the links in the text readable, and apart from other words, %s",
    (theme) => {
      open(LEGAL, theme);
      for (const Page of [PrivacyPage, CookiesPage, TermsPage]) {
        const { container, unmount } = render(<Page />);
        const links = [...container.querySelectorAll("article a")];
        expect(links).not.toHaveLength(0);
        for (const el of links) {
          expect(contrast(el)).toBeGreaterThanOrEqual(4.5);
          expect(value(el, "text-decoration")).toBe("underline");
        }
        unmount();
      }
    },
  );
});

describe("The style sheet of every page, for a visitor", () => {
  const EVERY_PAGE = [GLOBAL, "src/components/privacy/consent.css"];

  it.each(THEMES)("sets the small links of the footer readable and 44 high, %s", (theme) => {
    const { container } = render(<Footer />);
    const legal = within(container.querySelector(".foot-legal") as HTMLElement);
    const ways = [...legal.getAllByRole("link"), legal.getByRole("button")];
    expect(ways).toHaveLength(4);
    for (const wide of [320, 390, 1440]) {
      open(EVERY_PAGE, theme, wide);
      for (const way of ways) {
        expect([own(way, "display"), own(way, "align-items")]).toEqual(["inline-flex", "center"]);
        expect(parseFloat(own(way, "min-height"))).toBeGreaterThanOrEqual(44);
        expect(contrast(way)).toBeGreaterThanOrEqual(4.5);
        point(way);
        expect(contrast(way)).toBeGreaterThanOrEqual(4.5);
        expect(own(way, "text-decoration")).toContain("underline");
        point(null);
      }
    }
  });

  it.each(THEMES)("gives the cookie button the colour of the not-found page, %s", (theme) => {
    const { container } = render(
      <>
        <HTTPAccessErrorFallback status={404} message="This page could not be found." />
        <CookiePreferences />
      </>,
    );
    const drawn = container.querySelector("style")?.textContent ?? "";
    expect(drawn).toMatch(/^body\{color:#000;background:#fff;/);
    expect(drawn).toMatch(/\(prefers-color-scheme:dark\)\{body\{color:#fff;background:#000\}/);
    open(EVERY_PAGE, theme);
    const button = screen.getByRole("button", { name: "Cookie preferences" });
    expect([seen(button), own(button, "color")]).toEqual([true, "inherit"]);
    container.querySelector("h1")?.remove();
    expect(value(button, "color")).toMatch(/^#/);
  });
});
