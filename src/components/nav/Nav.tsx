"use client";
import { useEffect, useRef, useState } from "react";
import { Chat, Dots } from "@/components/primitives/icons";
import { EASE } from "@/components/primitives/Reveal";
import { ThemeToggle } from "@/components/primitives/ThemeToggle";
import { motion } from "framer-motion";
type NavProps = Readonly<{
  onOpenMenu: () => void;
}>;
type Tone = "dark" | "light" | null;

function useBackdropTone(ref: React.RefObject<HTMLElement | null>): Tone {
  const [tone, setTone] = useState<Tone>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof document.elementsFromPoint !== "function") return;
    let raf = 0;
    const sample = (): void => {
      const box = el.getBoundingClientRect();
      if (box.width === 0) return;
      const stack = document.elementsFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      const self = stack.findIndex((node) => el.contains(node));
      for (const node of stack.slice(self + 1)) {
        if (node.closest(".nav")) continue;
        const parts = getComputedStyle(node).backgroundColor.match(/[\d.]+/g);
        if (!parts || parts.length < 3) continue;
        if (parts.length > 3 && Number(parts[3]) < 0.5) continue;
        const lum =
          (0.2126 * Number(parts[0]) + 0.7152 * Number(parts[1]) + 0.0722 * Number(parts[2])) / 255;
        setTone(lum < 0.5 ? "dark" : "light");
        return;
      }
      setTone(null);
    };
    const schedule = (): void => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(sample);
    };
    schedule();
    const theme = new MutationObserver(schedule);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const settled = (event: TransitionEvent): void => {
      if (event.propertyName === "background-color") schedule();
    };
    document.addEventListener("transitionend", settled);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(raf);
      theme.disconnect();
      document.removeEventListener("transitionend", settled);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [ref]);
  return tone;
}

export function Nav({ onOpenMenu }: NavProps): React.ReactElement {
  const brandRef = useRef<HTMLAnchorElement>(null);
  const tone = useBackdropTone(brandRef);
  return (
    <motion.nav
      className={`nav${tone ? ` nav--on-${tone}` : ""}`}
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.7, ease: EASE, delay: 0.15 }}
    >
      <div className="wrap nav-in">
        <a href="#top" className="brand" ref={brandRef}>
          mzwakhe<span className="d">.</span>
        </a>
        <div className="pills">
          <ThemeToggle />
          <a href="#contact" className="pill pill-light">
            <span className="t">Let&apos;s talk</span>
            <span className="ic">
              <Chat />
            </span>
          </a>
          <button type="button" className="pill pill-dark" onClick={onOpenMenu}>
            Menu
            <span className="ic">
              <Dots />
            </span>
          </button>
        </div>
      </div>
    </motion.nav>
  );
}
