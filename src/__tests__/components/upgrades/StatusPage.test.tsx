import { readFileSync } from "node:fs";
import { act, render, screen, within } from "@testing-library/react";
import { useEffect } from "react";
import { StatusPage } from "@/components/upgrades/StatusPage";
import { DATA_CONTROLLER } from "@/lib/privacy/policy";
import { confirmView, unsubscribeView } from "@/lib/updates/pages";

jest.mock("@/hooks/useTapeScene", () => ({
  ...jest.requireActual("@/hooks/useTapeScene"),
  useTapeScene: () => null,
}));

const TOKEN = "A".repeat(43);

describe("StatusPage", () => {
  it("names the page with its title and keeps the top bar", () => {
    render(<StatusPage view={confirmView({ status: "confirmed" })} />);
    expect(screen.getByRole("heading", { level: 1, name: "You're on the list" })).toBeVisible();
    expect(screen.getByRole("switch", { name: "Dark mode" })).toBeInTheDocument();
  });

  it("posts the token from a plain form, so it works without JavaScript", () => {
    render(<StatusPage view={confirmView({ token: TOKEN })} />);
    const button = screen.getByRole("button", { name: "Confirm" });
    const form = button.closest("form");
    expect(form).toHaveAttribute("method", "post");
    expect(form).toHaveAttribute("action", "/api/updates/confirm");
    expect(form?.querySelector<HTMLInputElement>('input[name="token"]')?.value).toBe(TOKEN);
  });

  it("announces a retry line as an alert above the action", () => {
    render(<StatusPage view={unsubscribeView({ status: "error", token: TOKEN })} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong. Try again.");
    expect(screen.getByRole("button", { name: "Unsubscribe" })).toBeInTheDocument();
  });

  it("links onward when there is nothing to submit", () => {
    render(<StatusPage view={confirmView({ status: "expired" })} />);
    expect(screen.getByRole("link", { name: "Sign up again" })).toHaveAttribute(
      "href",
      "/upgrades",
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("writes to the contact address from a link that does not work, and still leads home", () => {
    const { container } = render(<StatusPage view={unsubscribeView({ token: "half-a-code" })} />);
    expect(screen.getByRole("link", { name: "Email me" })).toHaveAttribute(
      "href",
      `mailto:${DATA_CONTROLLER.email}?subject=Unsubscribe%20me`,
    );
    expect(within(screen.getByRole("banner")).getByRole("link")).toHaveAttribute("href", "/");
    expect(container.innerHTML).not.toContain("half-a-code");
  });

  it("grows with its words, and keeps the bar at the top above them", () => {
    const { container } = render(<StatusPage view={unsubscribeView({ status: "invalid" })} />);
    const style = document.createElement("style");
    style.textContent = ["gate", "status"]
      .map((name) => readFileSync(`src/components/upgrades/${name}.css`, "utf8"))
      .join("\n");
    container.append(style);
    const main = screen.getByRole("main");
    const [bar, words, stage] = [screen.getByRole("banner"), main, main.parentElement!].map((el) =>
      getComputedStyle(el),
    );
    expect(Number(bar.zIndex)).toBeGreaterThan(Number(words.zIndex));
    expect([bar.position, words.position, stage.height]).toEqual(["absolute", "relative", "auto"]);
    expect(stage.marginBottom).toBe("var(--ug-consent-inset, 0px)");
  });

  it("hides the tape from assistive technology", () => {
    const { container } = render(<StatusPage view={confirmView({})} />);
    expect(container.querySelector(".ug-tapes")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("StatusPage and the address it is opened with", () => {
  const given = jest.fn();
  const own = window.history.replaceState;
  const go = (address: string): void => own.call(window.history, null, "", address);
  function Around({ children }: React.PropsWithChildren): React.ReactNode {
    useEffect(() => {
      window.history.replaceState = (state, unused, address) => {
        given(address);
        own.call(window.history, state, unused, address);
      };
    }, []);
    return children;
  }
  const show = (address: string, view: typeof confirmView): (() => void) => {
    go(address);
    const asked = Object.fromEntries(new URLSearchParams(window.location.search));
    return render(
      <Around>
        <StatusPage view={view(asked)} />
      </Around>,
    ).unmount;
  };
  const wait = (): void => act(() => void jest.advanceTimersByTime(1000));

  beforeEach(() => {
    jest.useFakeTimers();
    given.mockClear();
  });
  afterEach(() => {
    jest.useRealTimers();
    window.history.replaceState = own;
    go("/");
  });

  describe.each([
    { path: "/updates/confirm", view: confirmView },
    { path: "/updates/unsubscribe", view: unsubscribeView },
  ])("$path", ({ path, view }) => {
    it.each([
      `?token=${TOKEN}`,
      `?token=${TOKEN}&status=error`,
      `?status=limited&token=${TOKEN}`,
      "?token=short",
      "?token=",
    ])("keeps its path alone, %s", (query) => {
      show(`${path}${query}`, view);
      wait();
      expect(window.location.href).toBe(`http://localhost${path}`);
      expect(given.mock.calls).toEqual([[path]]);
      const held = document.querySelector<HTMLInputElement>('form input[name="token"]');
      expect(held?.value).toBe(query.includes(TOKEN) ? TOKEN : undefined);
    });

    it.each(["", "?status=confirmed", "?status=removed", "?status=invalid", "?status=error"])(
      "keeps its address as it is, %s",
      (query) => {
        show(`${path}${query}`, view);
        wait();
        expect(window.location.href).toBe(`http://localhost${path}${query}`);
        expect(given).not.toHaveBeenCalled();
      },
    );

    it("changes no address once the visitor has gone on", () => {
      const leave = show(`${path}?token=${TOKEN}`, view);
      leave();
      go("/legal/terms?token=other");
      wait();
      expect(given).not.toHaveBeenCalled();
    });
  });
});
