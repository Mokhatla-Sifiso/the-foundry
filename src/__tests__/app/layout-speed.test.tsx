const mockSpeed = jest.fn();
jest.mock("@vercel/speed-insights/next", () => ({
  SpeedInsights: (props: unknown) => {
    mockSpeed(props);
    return null;
  },
}));
jest.mock("next/headers", () => ({ headers: async () => new Headers() }));

import { renderToStaticMarkup } from "react-dom/server";
import RootLayout from "@/app/layout";

type Sent = { type: string; url: string; route?: string };

describe("RootLayout page speed", () => {
  it("is measured once and hands over the origin and the path of the page", async () => {
    renderToStaticMarkup(await RootLayout({ children: <main /> }));
    expect(mockSpeed).toHaveBeenCalledTimes(1);
    const [{ beforeSend }] = mockSpeed.mock.calls[0] as [{ beforeSend?: (sent: Sent) => unknown }];
    const sent = { type: "vital", url: "https://site.example/a/b?word=x1#x2", route: "/a/[slug]" };
    expect(beforeSend?.({ ...sent })).toEqual({ ...sent, url: "https://site.example/a/b" });
  });
});
