import { isGranted, parseConsent, savedAnswer } from "@/lib/privacy/consent";

export const GA_MEASUREMENT_ID: string = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? "";
const TITLE_CHECK_MS = 50;
const TITLE_WAIT_MS = 1000;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export function isValidGaId(id: string): boolean {
  return /^G-[A-Z0-9]{4,}$/i.test(id);
}

export function isGaConfigured(): boolean {
  return isValidGaId(GA_MEASUREMENT_ID);
}

const STOP = `ga-disable-${GA_MEASUREMENT_ID}`;

export function analyticsAllowed(answer: string | null): boolean {
  return isGranted(parseConsent(answer), "analytics");
}

export function beginGa(): void {
  if (typeof window === "undefined" || STOP in window) return;
  const answer = savedAnswer();
  Object.defineProperty(window, STOP, {
    configurable: true,
    get: () => savedAnswer() !== answer || !analyticsAllowed(answer),
  });
}

function gaStopped(): boolean {
  return (window as unknown as Record<string, unknown>)[STOP] === true;
}

export function gaPage(path: string, pathBefore: string): void {
  if (typeof window === "undefined" || typeof window.gtag !== "function" || gaStopped()) return;
  const { origin } = window.location;
  window.gtag("set", { page_location: origin + path, page_referrer: origin + pathBefore });
}

export function gaPageView(path: string): (() => void) | undefined {
  if (typeof window === "undefined" || typeof window.gtag !== "function" || gaStopped())
    return undefined;
  const page = { page_path: path, page_location: window.location.origin + path };
  const titleBefore = document.title;
  let waited = 0;
  const timer = setInterval(() => {
    waited += TITLE_CHECK_MS;
    if (document.title === titleBefore && waited < TITLE_WAIT_MS) return;
    clearInterval(timer);
    if (gaStopped()) return;
    window.gtag?.("event", "page_view", { ...page, page_title: document.title });
  }, TITLE_CHECK_MS);
  return () => clearInterval(timer);
}

export function clearGaCookies(): void {
  if (typeof document === "undefined") return;
  const names = document.cookie
    .split("; ")
    .map((entry) => entry.split("=")[0])
    .filter((name) => name === "_ga" || name === "_gid" || name.startsWith("_ga_"));
  const labels = location.hostname.split(".");
  const hosts = labels.map((_, at) => labels.slice(at).join("."));
  for (const name of names) {
    document.cookie = `${name}=; Max-Age=0; Path=/`;
    for (const host of hosts) document.cookie = `${name}=; Max-Age=0; Path=/; Domain=${host}`;
  }
}
