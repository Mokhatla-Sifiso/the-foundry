import {
  NEWSPRINT,
  columnLeft,
  columnWidth,
  planStories,
  pseudoWord,
  splitColumns,
} from "@/lib/name-mark/newsprint-layout";
import { createRandom } from "@/lib/name-mark/wind";

describe("pseudoWord", () => {
  it("builds lowercase words no shorter than asked and is repeatable", () => {
    const a = createRandom(3);
    const b = createRandom(3);
    for (let i = 0; i < 300; i++) {
      const word = pseudoWord(a, 3);
      expect(word).toMatch(/^[a-z]{3,}$/);
      expect(pseudoWord(b, 3)).toBe(word);
    }
  });

  it("keeps one letter words rare", () => {
    const random = createRandom(5);
    const words = Array.from({ length: 2000 }, () => pseudoWord(random));
    const single = words.filter((w) => w.length === 1).length / words.length;
    expect(single).toBeGreaterThan(0.02);
    expect(single).toBeLessThan(0.12);
  });
});

describe("columns", () => {
  it("fills the page between the margins with equal columns and gutters", () => {
    const width = columnWidth(NEWSPRINT);
    expect(columnLeft(NEWSPRINT, 0)).toBe(NEWSPRINT.margin);
    const last = columnLeft(NEWSPRINT, NEWSPRINT.columns - 1) + width;
    expect(last).toBeCloseTo(NEWSPRINT.size - NEWSPRINT.margin);
    expect(columnLeft(NEWSPRINT, 1) - columnLeft(NEWSPRINT, 0)).toBeCloseTo(
      width + NEWSPRINT.gutter,
    );
  });
});

describe("splitColumns", () => {
  it("always spans every column, whatever the column count", () => {
    const random = createRandom(14);
    [1, 2, 4, 5, 6, 7, 9].forEach((columns) => {
      for (let i = 0; i < 40; i++) {
        const spans = splitColumns(columns, random);
        expect(spans.reduce((a, b) => a + b, 0)).toBe(columns);
        spans.forEach((span) => expect(span).toBeGreaterThan(0));
      }
    });
  });
});

describe("planStories", () => {
  it("tiles every band across all columns inside the margins", () => {
    const stories = planStories(NEWSPRINT, createRandom(9));
    expect(stories.length).toBeGreaterThan(3);
    const bands = new Map<number, number>();
    stories.forEach((story) => {
      expect(story.top).toBeGreaterThanOrEqual(NEWSPRINT.margin);
      expect(story.bottom).toBeLessThanOrEqual(NEWSPRINT.size - NEWSPRINT.margin);
      expect(story.bottom).toBeGreaterThan(story.top);
      expect(story.column + story.span).toBeLessThanOrEqual(NEWSPRINT.columns);
      bands.set(story.top, (bands.get(story.top) ?? 0) + story.span);
    });
    bands.forEach((span) => expect(span).toBe(NEWSPRINT.columns));
    const tops = [...bands.keys()].sort((a, b) => a - b);
    tops.slice(1).forEach((top, i) => {
      const above = stories.find((s) => s.top === tops[i]);
      expect(top).toBeGreaterThan(above?.bottom ?? Infinity);
    });
  });
});
