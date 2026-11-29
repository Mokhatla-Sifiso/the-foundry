jest.mock("framer-motion");

import type { Metadata } from "next";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { metadata as home } from "@/app/page";
import { metadata as gate } from "@/app/upgrades/page";
import { metadata as privacy } from "@/app/legal/privacy/page";
import { metadata as cookies } from "@/app/legal/cookies/page";
import { metadata as terms } from "@/app/legal/terms/page";

const PAGES: Readonly<Record<string, Metadata>> = {
  "/": home,
  "/legal/privacy": privacy,
  "/legal/cookies": cookies,
  "/legal/terms": terms,
};

const sitemapPaths = sitemap().map((entry) => new URL(entry.url).pathname);

const rules = robots().rules;
const disallowed = (Array.isArray(rules) ? rules : [rules]).flatMap((rule) =>
  [rule.disallow ?? []].flat(),
);

describe("sitemap and robots.txt", () => {
  it.each(sitemapPaths)("lists %s, which robots.txt lets crawlers fetch", (path) => {
    expect(disallowed.filter((prefix) => path.startsWith(prefix))).toEqual([]);
  });

  it("lists exactly the pages that declare their own canonical URL", () => {
    expect([...sitemapPaths].sort()).toEqual(Object.keys(PAGES).sort());
  });
});

describe("canonical URLs", () => {
  it.each(Object.entries(PAGES))("%s names itself as canonical", (path, metadata) => {
    expect(metadata.alternates?.canonical).toBe(path);
  });

  it("points the upgrades gate, served in place of any gated URL, at the home page", () => {
    expect(gate.alternates?.canonical).toBe("/");
  });
});
