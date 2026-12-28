"use client";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { withoutQuery } from "@/lib/analytics/address";

type BeforeSend = NonNullable<React.ComponentProps<typeof SpeedInsights>["beforeSend"]>;

const nameThePage: BeforeSend = (event) => ({ ...event, url: withoutQuery(event.url) });

export function PageSpeed(): React.ReactElement {
  return <SpeedInsights beforeSend={nameThePage} />;
}
