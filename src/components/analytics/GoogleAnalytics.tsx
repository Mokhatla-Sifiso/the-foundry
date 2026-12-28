"use client";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useConsent } from "@/components/privacy/ConsentProvider";
import { isGranted } from "@/lib/privacy/consent";
import {
  GA_MEASUREMENT_ID,
  clearGaCookies,
  gaPage,
  gaPageView,
  isGaConfigured,
  setGaDisabled,
} from "@/lib/analytics/ga";

const PAGES_WITHOUT = new Set(["/updates/confirm", "/updates/unsubscribe"]);

type GoogleAnalyticsProps = Readonly<{ nonce?: string }>;

export function GoogleAnalytics({ nonce }: GoogleAnalyticsProps): React.ReactElement | null {
  const { record } = useConsent();
  const pathname = usePathname();
  const granted = isGaConfigured() && isGranted(record, "analytics");
  const [beganWithout] = useState(() => PAGES_WITHOUT.has(pathname));
  const active = granted && !beganWithout && !PAGES_WITHOUT.has(pathname);
  const everGranted = useRef(false);
  const firstView = useRef(true);
  const pathSeen = useRef(pathname);

  useEffect(() => {
    if (granted) {
      everGranted.current = true;
      setGaDisabled(false);
      return;
    }
    if (everGranted.current) {
      everGranted.current = false;
      firstView.current = true;
      setGaDisabled(true);
      clearGaCookies();
    }
  }, [granted]);

  useEffect(() => {
    const pathBefore = pathSeen.current;
    pathSeen.current = pathname;
    if (!active) return;
    if (firstView.current) {
      firstView.current = false;
      return;
    }
    gaPage(pathname, pathBefore);
    return gaPageView(pathname);
  }, [active, pathname]);

  if (!active) return null;

  return (
    <>
      <Script
        id="ga-src"
        strategy="afterInteractive"
        nonce={nonce}
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
      />
      <Script id="ga-init" strategy="afterInteractive" nonce={nonce}>
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('set',{page_location:location.origin+location.pathname,page_referrer:document.referrer.split(/[?#]/)[0]});gtag('config','${GA_MEASUREMENT_ID}',{allow_google_signals:false,allow_ad_personalization_signals:false});`}
      </Script>
    </>
  );
}
