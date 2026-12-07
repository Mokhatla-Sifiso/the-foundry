import { stainGrid } from "@/lib/name-mark/newsprint-age";
import { createRandom } from "@/lib/name-mark/wind";

describe("stainGrid", () => {
  it("returns a non negative grid of yellowing amounts", () => {
    const grid = stainGrid(createRandom(4));
    expect(grid).toHaveLength(33 * 33);
    expect(Math.min(...grid)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...grid)).toBeGreaterThan(0);
  });
});
