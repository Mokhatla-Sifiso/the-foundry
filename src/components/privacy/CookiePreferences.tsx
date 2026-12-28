"use client";
import { useConsent } from "./ConsentProvider";
import "./consent.css";

export function CookiePreferences(): React.ReactElement {
  const { reopen } = useConsent();
  return (
    <button type="button" className="cookie-preferences" onClick={reopen}>
      Cookie preferences
    </button>
  );
}
