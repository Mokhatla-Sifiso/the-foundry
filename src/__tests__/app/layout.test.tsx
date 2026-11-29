jest.mock("@vercel/speed-insights/next", () => ({ SpeedInsights: () => null }));

import { metadata } from "@/app/layout";
describe("RootLayout metadata", () => {
  it("publishes the spec title with a templated suffix", () => {
    expect(metadata.title).toEqual(
      expect.objectContaining({
        default: expect.stringMatching(/Mzwakhe Mokhatla/),
        template: expect.stringMatching(/Mzwakhe Mokhatla/),
      }),
    );
  });
  it("uses the spec tagline as the description", () => {
    expect(metadata.description).toMatch(/turning ideas into digital realities/i);
  });
  it("opts into indexing", () => {
    expect(metadata.robots).toEqual(expect.objectContaining({ index: true, follow: true }));
  });
  it("leaves the canonical URL to each page instead of pointing every page at the home page", () => {
    expect(metadata.alternates?.canonical).toBeUndefined();
  });
  it("offers the Ink mark in every icon slot and never the portrait", () => {
    const icons = JSON.stringify(metadata.icons);
    expect(icons).toContain("/favicon.ico?v=3");
    expect(icons).toContain("/icon.svg?v=3");
    expect(icons).toContain("/apple-touch-icon.png?v=3");
    expect(icons).not.toContain("Potrait");
  });
});
