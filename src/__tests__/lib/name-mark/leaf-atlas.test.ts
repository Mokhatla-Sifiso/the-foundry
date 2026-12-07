import { isLeafAtlas } from "@/lib/name-mark/leaf-atlas";

const entry = { u: 0.1, v: 0.5, w: 0.2, h: 0.4 };

describe("isLeafAtlas", () => {
  it("accepts the manifest the asset script writes", () => {
    expect(isLeafAtlas({ image: "/img/hero-leaves.webp", leaves: [entry, entry] })).toBe(true);
  });

  it.each([
    ["null", null],
    ["a string", "leaves"],
    ["a missing image", { leaves: [entry] }],
    ["an absolute url", { image: "https://example.com/a.webp", leaves: [entry] }],
    ["no leaves", { image: "/img/a.webp", leaves: [] }],
    ["leaves that are not a list", { image: "/img/a.webp", leaves: entry }],
    ["a null entry", { image: "/img/a.webp", leaves: [null] }],
    ["a missing coordinate", { image: "/img/a.webp", leaves: [{ u: 0, v: 0, w: 0.2 }] }],
    ["a coordinate outside the atlas", { image: "/img/a.webp", leaves: [{ ...entry, u: 1.2 }] }],
    ["a non-finite coordinate", { image: "/img/a.webp", leaves: [{ ...entry, h: Number.NaN }] }],
  ])("rejects %s", (_, value) => {
    expect(isLeafAtlas(value)).toBe(false);
  });
});
