import { withoutQuery } from "@/lib/analytics/address";

describe("withoutQuery", () => {
  it.each([
    ["https://site.example/updates/confirm?word=made-up", "https://site.example/updates/confirm"],
    ["https://site.example/legal/terms#made-up", "https://site.example/legal/terms"],
    ["https://site.example/a/b?one=1&two=2#made-up?three", "https://site.example/a/b"],
    ["http://localhost:3100/a?next=https://other.example/b", "http://localhost:3100/a"],
    ["https://name:word@site.example/a", "https://site.example/a"],
    ["https://site.example/a/b", "https://site.example/a/b"],
    ["https://site.example", "https://site.example/"],
    ["", ""],
    ["no address?word=made-up", ""],
    ["/a/b?word=made-up", ""],
  ])("makes of %j the origin and the path: %j", (address, kept) => {
    expect(withoutQuery(address)).toBe(kept);
  });
});
