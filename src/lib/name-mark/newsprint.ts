import {
  NEWSPRINT,
  capital,
  columnLeft,
  columnWidth,
  planStories,
  pseudoWord,
  sentence,
  type NewsprintContext,
  type NewsprintSpec,
  type Story,
} from "./newsprint-layout";
import { age } from "./newsprint-age";
import type { Random } from "./wind";

function justify(
  context: NewsprintContext,
  words: string[],
  left: number,
  width: number,
  y: number,
  stretch: boolean,
): void {
  const widths = words.map((w) => context.measureText(w).width);
  const used = widths.reduce((a, b) => a + b, 0);
  const space = context.measureText(" ").width;
  const gap = stretch && words.length > 1 ? (width - used) / (words.length - 1) : space;
  let x = left;
  words.forEach((word, i) => {
    context.fillText(word, x, y);
    x += widths[i] + gap;
  });
}

function fit(context: NewsprintContext, words: string[], width: number): string[] {
  const space = context.measureText(" ").width;
  const line: string[] = [];
  let used = 0;
  for (const word of words) {
    const next = context.measureText(word).width;
    const gap = line.length > 0 ? space : 0;
    if (used + gap + next > width) {
      if (line.length > 0) break;
      continue;
    }
    used += gap + next;
    line.push(word);
  }
  return line;
}

function setBody(
  context: NewsprintContext,
  spec: NewsprintSpec,
  left: number,
  width: number,
  top: number,
  bottom: number,
  random: Random,
): void {
  context.font = `${spec.body}px ${spec.serif}`;
  const space = context.measureText(" ").width;
  let y = top + spec.leading;
  let queue: string[] = [];
  let indent = true;
  while (y <= bottom) {
    if (queue.length === 0) {
      queue = Array.from({ length: 2 + Math.floor(random() * 4) }, () =>
        sentence(random, 5 + Math.floor(random() * 12)),
      ).flat();
      indent = true;
    }
    const start = left + (indent ? spec.body * 1.2 : 0);
    const room = left + width - start;
    const line: string[] = [];
    let used = 0;
    while (queue.length > 0) {
      const next = context.measureText(queue[0]).width;
      if (next > room) {
        queue.shift();
        continue;
      }
      if (line.length > 0 && used + space + next > room) break;
      used += (line.length > 0 ? space : 0) + next;
      line.push(queue.shift() as string);
    }
    justify(context, line, start, room, y, queue.length > 0);
    indent = false;
    y += spec.leading;
  }
}

function setHeadline(
  context: NewsprintContext,
  spec: NewsprintSpec,
  story: Story,
  width: number,
  random: Random,
): number {
  const size = Math.round(13 + story.span * 4 + random() * 4);
  context.font = `bold ${size}px ${spec.serif}`;
  const left = columnLeft(spec, story.column);
  const lines = 1 + Math.floor(random() * 2);
  let y = story.top + size;
  for (let i = 0; i < lines; i++) {
    const words = fit(
      context,
      Array.from({ length: 12 }, () => capital(pseudoWord(random, 3))),
      width,
    );
    justify(context, words, left, width, y, false);
    y += size * 1.08;
  }
  if (story.span >= 3 && random() < 0.4) {
    const deck = Math.round(size * 0.5);
    context.font = `italic ${deck}px ${spec.serif}`;
    const words = fit(context, sentence(random, 4 + Math.floor(random() * 4)), width);
    justify(context, words, left, width, y + 2, false);
    y += deck * 1.5;
  }
  return y;
}

export function photoTone(u: number, v: number, seed: number): number {
  const wave =
    Math.sin(u * 6.1 + seed) * 0.5 +
    Math.sin(v * 4.7 - seed * 1.3) * 0.5 +
    Math.sin((u + v) * 9.3 + seed * 2.1) * 0.25;
  const horizon = 1 / (1 + Math.exp((v - 0.55 - Math.sin(u * 3 + seed) * 0.08) * 14));
  return Math.min(1, Math.max(0, 0.45 + wave * 0.22 - horizon * 0.25));
}

function setPhoto(
  context: NewsprintContext,
  spec: NewsprintSpec,
  left: number,
  top: number,
  width: number,
  height: number,
  random: Random,
): void {
  const seed = random() * 10;
  const pitch = spec.dot;
  context.beginPath();
  for (let y = pitch / 2; y < height; y += pitch) {
    const shift = Math.round(y / pitch) % 2 === 0 ? 0 : pitch / 2;
    for (let x = pitch / 2 + shift; x < width; x += pitch) {
      const dark = photoTone(x / width, y / height, seed);
      const radius = (pitch / 2) * Math.sqrt(dark) * 1.15;
      if (radius < 0.25) continue;
      context.moveTo(left + x + radius, top + y);
      context.arc(left + x, top + y, radius, 0, Math.PI * 2);
    }
  }
  context.fill();
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(left, top);
  context.lineTo(left + width, top);
  context.lineTo(left + width, top + height);
  context.lineTo(left, top + height);
  context.lineTo(left, top);
  context.stroke();
}

function setStory(
  context: NewsprintContext,
  spec: NewsprintSpec,
  story: Story,
  random: Random,
): void {
  const column = columnWidth(spec);
  const width = column * story.span + spec.gutter * (story.span - 1);
  const left = columnLeft(spec, story.column);
  let top = setHeadline(context, spec, story, width, random);
  if (story.span >= 2 && random() < 0.4) {
    const height = Math.min(story.bottom - top - spec.leading * 6, width * (0.3 + random() * 0.15));
    if (height > spec.leading * 6) {
      setPhoto(context, spec, left, top, width, height, random);
      context.font = `italic ${spec.body - 1}px ${spec.serif}`;
      const caption = fit(context, sentence(random, 6), width);
      justify(context, caption, left, width, top + height + spec.leading, false);
      top += height + spec.leading * 1.6;
    }
  }
  for (let c = 0; c < story.span; c++) {
    setBody(context, spec, left + c * (column + spec.gutter), column, top, story.bottom, random);
  }
  if (story.column > 0) {
    const x = left - spec.gutter / 2;
    context.beginPath();
    context.moveTo(x, story.top);
    context.lineTo(x, story.bottom);
    context.stroke();
  }
}

export function typesetNewsprint(
  context: NewsprintContext,
  random: Random,
  spec: NewsprintSpec = NEWSPRINT,
): Story[] {
  const [r, g, b] = spec.paper;
  context.fillStyle = `rgb(${r}, ${g}, ${b})`;
  context.fillRect(0, 0, spec.size, spec.size);
  context.fillStyle = spec.ink;
  context.strokeStyle = spec.ink;
  context.lineWidth = 1;
  context.textBaseline = "alphabetic";
  const stories = planStories(spec, random);
  stories.forEach((story) => setStory(context, spec, story, random));
  const rules = new Set(stories.map((s) => s.bottom));
  rules.forEach((y) => {
    if (y >= spec.size - spec.margin) return;
    context.beginPath();
    context.moveTo(spec.margin, y + spec.leading / 2);
    context.lineTo(spec.size - spec.margin, y + spec.leading / 2);
    context.stroke();
  });
  age(context, spec, random);
  return stories;
}
