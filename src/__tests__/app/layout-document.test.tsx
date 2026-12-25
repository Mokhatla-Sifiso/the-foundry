jest.mock("@vercel/speed-insights/next", () => ({ SpeedInsights: () => null }));
jest.mock("next/headers", () => ({ headers: async () => new Headers() }));

import RootLayout from "@/app/layout";

describe("RootLayout document", () => {
  it("tells the framework on the html element that the page scrolls smoothly", async () => {
    const root = await RootLayout({ children: null });
    expect(root.type).toBe("html");
    expect(root.props).toMatchObject({ lang: "en", "data-scroll-behavior": "smooth" });
  });
});
