export const titleLayouts = ["wide-headline", "centered-stack", "corner-stack"] as const;
export type TitleLayout = typeof titleLayouts[number];
export type TitleBlock = {
  lines: string[]; size: number; firstBaseline: number; leading: number;
  subtitleBaseline: number; x: number; anchor: "middle" | "start" | "end";
};

// Measure at a common size before fitting all lines to the same type scale.
export async function fitTitle(title: string, layout: TitleLayout, right: boolean, measureWidth: (value: string) => number | Promise<number>, theme: "modernist" | "swiss" = "modernist"): Promise<TitleBlock> {
  const words = title.trim().match(/\([^)]*\)|\S+/g) ?? [""];
  const corner = layout === "corner-stack";
  const count = Math.min(words.length, corner ? 3 : layout === "centered-stack" ? 2 : 1);
  const cache = new Map<string, number>();
  async function measure(value: string) {
    if (!value) return 0;
    const cached = cache.get(value);
    if (cached !== undefined) return cached;
    const width = await measureWidth(value);
    cache.set(value, width);
    return width;
  }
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
  if (theme === "swiss") {
    const wide = layout === "wide-headline";
    const size = Math.floor(Math.min(wide ? 112 : 144 / count, (corner ? 470 : 716) * 80 / widest));
    const leading = size * 0.97;
    const firstBaseline = 91 - (count - 1) * leading / 2 + size * 0.26;
    return { lines, size, leading, firstBaseline, subtitleBaseline: firstBaseline + (count - 1) * leading + 36,
      x: wide ? 34 : corner ? (right ? 766 : 34) : 400,
      anchor: wide ? "start" : corner ? (right ? "end" : "start") : "middle" };
  }
  const size = Math.floor(Math.min(layout === "wide-headline" ? 94 : corner ? 67 : 83,
    (corner ? 423 : 712) * 80 / widest, 140 / count));
  const leading = size * 0.99;
  const firstBaseline = 98 - (count - 1) * leading / 2 + size * 0.22;
  return {lines, size, leading, firstBaseline, subtitleBaseline:firstBaseline + (count - 1) * leading + 28,
    x:corner ? (right ? 766 : 34) : 400, anchor:corner ? (right ? "end" : "start") : "middle"};
}
