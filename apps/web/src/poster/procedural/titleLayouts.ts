import { geometricTitle, measureGeometric } from "./bauhausType";
import type { Theme } from "./themes";

export const titleLayouts = ["wide-headline", "centered-stack", "corner-stack"] as const;
const bauhausLayouts = [...titleLayouts, "asymmetric", "vertical", "exhibition"] as const;
const minimalLayouts = ["column-grid", "lower-margin", "quiet-field", "letterspaced"] as const;
const modernistLayouts = ["staircase", "waterline", "book-jacket"] as const;
// Orbit remains readable on saved posters but is disabled for new requests.
export type PrintLayout = typeof minimalLayouts[number] | typeof modernistLayouts[number] | "orbit";
export type TitleLayout = typeof bauhausLayouts[number] | PrintLayout;
export function layoutsFor(theme: Theme): readonly TitleLayout[] {
  return theme === "bauhaus" ? bauhausLayouts : theme === "swiss" ? minimalLayouts : modernistLayouts;
}

// Keep older explicit requests and CLI flags working outside the shuffle.
export function supportsLayout(theme: Theme, layout: TitleLayout) {
  return layoutsFor(theme).includes(layout) || titleLayouts.some(id => id === layout);
}

export function isPrintLayout(layout: TitleLayout): layout is PrintLayout {
  return !bauhausLayouts.some(id => id === layout);
}
export type TitleBlock = {
  layout: TitleLayout; lines: string[]; size: number; firstBaseline: number; leading: number;
  subtitleBaseline: number; x: number; anchor: "middle" | "start" | "end";
};

// Measure at a common size before fitting all lines to the same type scale.
export async function fitTitle(title: string, layout: TitleLayout, right: boolean, measureWidth: (value: string) => number | Promise<number>, theme: Theme = "modernist"): Promise<TitleBlock> {
  if (theme === "bauhaus") {
    title = title.toLowerCase().trim().replace(/\s+/g, " ");
    if (geometricTitle(title)) measureWidth = measureGeometric;
  }
  const words = title.trim().match(/\([^)]*\)|\S+/g) ?? [""];
  const corner = layout === "corner-stack";
  const cache = new Map<string, number>();
  async function measure(value: string) {
    if (!value) return 0;
    const cached = cache.get(value);
    if (cached !== undefined) return cached;
    const width = await measureWidth(value);
    cache.set(value, width);
    return width;
  }
  const stack = layout === "centered-stack" || layout === "exhibition"
    || (layout === "asymmetric" && words.length > 1 && await measure(words.join(" ")) > 960);
  const count = Math.min(words.length, corner ? 3 : stack ? 2 : 1);
  const lines: string[] = [];
  let start = 0;
  for (let slots = count; slots > 1; slots--) {
    const target = await measure(words.slice(start).join(" ")) / slots;
    let best = start + 1, error = Infinity;
    for (let end = start + 1; end <= words.length - slots + 1; end++) {
      const delta = Math.abs(await measure(words.slice(start, end).join(" ")) - target);
      if (delta > error) break;
      error = delta; best = end;
    }
    lines.push(words.slice(start, best).join(" "));
    start = best;
  }
  lines.push(words.slice(start).join(" "));
  const widest = Math.max(1, ...await Promise.all(lines.map(measure)));
  if (theme === "bauhaus") {
    if (layout === "vertical") {
      return { layout, lines, size: Math.min(126, 1120 * 80 / widest), leading: 0, firstBaseline: 112,
        subtitleBaseline: 1010, x: 0, anchor: "start" };
    }
    if (layout === "asymmetric" || layout === "exhibition") {
      const grid = layout === "exhibition";
      const size = Math.min((grid ? 164 : 96) / count, (grid ? 514 : 544) * 80 / widest);
      const leading = size * 1.18;
      return { layout, lines, size, leading, firstBaseline: (grid ? 108 : 80) + size * 0.25 - (count - 1) * leading / 2,
        subtitleBaseline: grid ? 196 : 155, x: grid ? 28 : 32, anchor: "start" };
    }
    const size = Math.min(109 / count, (corner ? 510 : 724) * 80 / widest);
    const leading = size * 1.18;
    const firstBaseline = (148 - (count - 1) * leading) / 2 + size * 0.28;
    return { layout, lines, size, leading, firstBaseline, subtitleBaseline: 169,
      x: corner ? (right ? 766 : 34) : 400, anchor: corner ? (right ? "end" : "start") : "middle" };
  }
  if (theme === "swiss") {
    const wide = layout === "wide-headline";
    const size = Math.floor(Math.min(wide ? 112 : 144 / count, (corner ? 470 : 716) * 80 / widest));
    const leading = size * 0.97;
    const firstBaseline = 91 - (count - 1) * leading / 2 + size * 0.26;
    return { layout, lines, size, leading, firstBaseline, subtitleBaseline: firstBaseline + (count - 1) * leading + 36,
      x: wide ? 34 : corner ? (right ? 766 : 34) : 400,
      anchor: wide ? "start" : corner ? (right ? "end" : "start") : "middle" };
  }
  const size = Math.floor(Math.min(layout === "wide-headline" ? 94 : corner ? 67 : 83,
    (corner ? 423 : 712) * 80 / widest, 140 / count));
  const leading = size * 0.99;
  const firstBaseline = 98 - (count - 1) * leading / 2 + size * 0.22;
  return {layout, lines, size, leading, firstBaseline, subtitleBaseline:firstBaseline + (count - 1) * leading + 28,
    x:corner ? (right ? 766 : 34) : 400, anchor:corner ? (right ? "end" : "start") : "middle"};
}
