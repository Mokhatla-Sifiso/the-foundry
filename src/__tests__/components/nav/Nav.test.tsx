jest.mock("framer-motion");
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Nav } from "@/components/nav/Nav";
describe("Nav", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
  });
  it("renders the mzwakhe. brand linking to #top", () => {
    const { container } = render(<Nav onOpenMenu={() => {}} />);
    const brand = container.querySelector("a.brand") as HTMLAnchorElement;
    expect(brand).not.toBeNull();
    expect(brand.textContent).toBe("mzwakhe.");
    expect(brand.getAttribute("href")).toBe("#top");
  });
  it("renders the Let's talk pill and Menu trigger", () => {
    render(<Nav onOpenMenu={() => {}} />);
    expect(screen.getByRole("link", { name: /let's talk/i })).toHaveAttribute("href", "#contact");
    expect(screen.getByRole("button", { name: /menu/i })).toBeInTheDocument();
  });
  it("calls onOpenMenu when the Menu button is clicked", async () => {
    const open = jest.fn();
    const user = userEvent.setup();
    render(<Nav onOpenMenu={open} />);
    await user.click(screen.getByRole("button", { name: /menu/i }));
    expect(open).toHaveBeenCalledTimes(1);
  });
  it("renders the theme switch", () => {
    render(<Nav onOpenMenu={() => {}} />);
    expect(screen.getByRole("switch", { name: "Dark mode" })).toBeInTheDocument();
  });

  describe("backdrop tone", () => {
    const frame = (): Promise<void> =>
      act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
    let backdrop: HTMLDivElement;
    let overlay: HTMLDivElement;
    let original: typeof document.elementsFromPoint | undefined;

    beforeEach(() => {
      original = document.elementsFromPoint;
      backdrop = document.createElement("div");
      overlay = document.createElement("div");
      overlay.style.backgroundColor = "rgb(2, 2, 2)";
      document.body.append(backdrop, overlay);
    });

    afterEach(() => {
      backdrop.remove();
      overlay.remove();
      Object.defineProperty(document, "elementsFromPoint", { configurable: true, value: original });
    });

    function mountOver(stack: () => Element[]): () => HTMLElement {
      Object.defineProperty(document, "elementsFromPoint", { configurable: true, value: stack });
      const { container } = render(<Nav onOpenMenu={() => {}} />);
      const brand = container.querySelector("a.brand") as HTMLAnchorElement;
      jest.spyOn(brand, "getBoundingClientRect").mockReturnValue({
        left: 0,
        top: 0,
        width: 120,
        height: 30,
        right: 120,
        bottom: 30,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
      return () => container.querySelector("nav") as HTMLElement;
    }

    it("reads the surface under the brand, not an overlay above it", async () => {
      backdrop.style.backgroundColor = "rgb(185, 180, 171)";
      const nav = mountOver(() => [overlay, nav().querySelector("a.brand") as Element, backdrop]);
      window.dispatchEvent(new Event("resize"));
      await frame();
      expect(nav().className).toContain("nav--on-light");
    });

    it("samples again when the theme changes", async () => {
      backdrop.style.backgroundColor = "rgb(185, 180, 171)";
      const nav = mountOver(() => [nav().querySelector("a.brand") as Element, backdrop]);
      window.dispatchEvent(new Event("resize"));
      await frame();
      expect(nav().className).toContain("nav--on-light");
      backdrop.style.backgroundColor = "rgb(2, 2, 2)";
      document.documentElement.setAttribute("data-theme", "dark");
      await frame();
      expect(nav().className).toContain("nav--on-dark");
    });

    it("samples again once a background colour transition settles", async () => {
      backdrop.style.backgroundColor = "rgb(2, 2, 2)";
      let samples = 0;
      const nav = mountOver(() => {
        samples++;
        return [nav().querySelector("a.brand") as Element, backdrop];
      });
      window.dispatchEvent(new Event("resize"));
      await frame();
      await frame();
      expect(nav().className).toContain("nav--on-dark");
      const before = samples;
      const other = new Event("transitionend", { bubbles: true });
      Object.defineProperty(other, "propertyName", { value: "opacity" });
      backdrop.dispatchEvent(other);
      await frame();
      expect(samples).toBe(before);
      backdrop.style.backgroundColor = "rgb(185, 180, 171)";
      const settled = new Event("transitionend", { bubbles: true });
      Object.defineProperty(settled, "propertyName", { value: "background-color" });
      backdrop.dispatchEvent(settled);
      await frame();
      expect(samples).toBeGreaterThan(before);
      expect(nav().className).toContain("nav--on-light");
    });
  });
});
