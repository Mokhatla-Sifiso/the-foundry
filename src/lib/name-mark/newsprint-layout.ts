import type { Random } from "./wind";

export type NewsprintContext = Pick<
  CanvasRenderingContext2D,
  | "fillStyle"
  | "strokeStyle"
  | "lineWidth"
  | "font"
  | "textBaseline"
  | "fillRect"
  | "fillText"
  | "measureText"
  | "beginPath"
  | "moveTo"
  | "lineTo"
  | "stroke"
  | "arc"
  | "fill"
  | "getImageData"
  | "putImageData"
>;

export interface NewsprintSpec {
  size: number;
  margin: number;
  columns: number;
  gutter: number;
  body: number;
  leading: number;
  dot: number;
  paper: readonly [number, number, number];
  ink: string;
  serif: string;
}

export interface Story {
  column: number;
  span: number;
  top: number;
  bottom: number;
}

export const NEWSPRINT: NewsprintSpec = {
  size: 1024,
  margin: 26,
  columns: 6,
  gutter: 14,
  body: 11,
  leading: 13.4,
  dot: 4,
  paper: [232, 225, 206],
  ink: "rgb(30, 28, 25)",
  serif: '"Times New Roman", Times, Georgia, "Noto Serif", serif',
};

const LETTERS = "etaoinshrdlcumwfgypbvkjxqz";

const WEIGHTS = [
  12.7, 9.1, 8.2, 7.5, 7, 6.7, 6.3, 6.1, 6, 4.3, 4, 2.8, 2.8, 2.4, 2.4, 2.2, 2, 2, 1.9, 1.5, 1, 0.8,
  0.2, 0.2, 0.1, 0.1,
];

const WEIGHT_TOTAL = WEIGHTS.reduce((a, b) => a + b, 0);

const SPLITS: ReadonlyArray<ReadonlyArray<number>> = [
  [6],
  [4, 2],
  [2, 4],
  [3, 3],
  [2, 2, 2],
  [3, 2, 1],
  [1, 3, 2],
];

function letter(random: Random): string {
  let pick = random() * WEIGHT_TOTAL;
  for (let i = 0; i < LETTERS.length; i++) {
    pick -= WEIGHTS[i];
    if (pick <= 0) return LETTERS[i];
  }
  return "e";
}

export function pseudoWord(random: Random, shortest = 1): string {
  const length = random() < 0.06 ? shortest : shortest + 1 + Math.floor(random() ** 1.4 * 8);
  let word = "";
  for (let i = 0; i < length; i++) word += letter(random);
  return word;
}

export function capital(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export function sentence(random: Random, words: number): string[] {
  return Array.from({ length: words }, (_, i) => {
    const word = pseudoWord(random);
    const text = i === 0 ? capital(word) : word;
    if (i === words - 1) return `${text}.`;
    return random() < 0.08 ? `${text},` : text;
  });
}

export function columnLeft(spec: NewsprintSpec, column: number): number {
  const width = columnWidth(spec);
  return spec.margin + column * (width + spec.gutter);
}

export function columnWidth(spec: NewsprintSpec): number {
  const inner = spec.size - spec.margin * 2;
  return (inner - spec.gutter * (spec.columns - 1)) / spec.columns;
}

export function splitColumns(columns: number, random: Random): ReadonlyArray<number> {
  const fitting = SPLITS.filter((split) => split.reduce((a, b) => a + b, 0) === columns);
  if (fitting.length > 0) return fitting[Math.floor(random() * fitting.length)];
  const spans: number[] = [];
  let left = columns;
  while (left > 0) {
    const span = Math.min(left, 1 + Math.floor(random() * Math.min(3, left)));
    spans.push(span);
    left -= span;
  }
  return spans;
}

export function planStories(spec: NewsprintSpec, random: Random): Story[] {
  const stories: Story[] = [];
  const bottom = spec.size - spec.margin;
  let top = spec.margin;
  while (top < bottom - spec.leading * 6) {
    const height = Math.min(bottom - top, spec.size * (0.22 + random() * 0.2));
    const next = bottom - (top + height) < spec.leading * 8 ? bottom : top + height;
    const split = splitColumns(spec.columns, random);
    let column = 0;
    split.forEach((span) => {
      stories.push({ column, span, top, bottom: next });
      column += span;
    });
    top = next + spec.leading;
  }
  return stories;
}
