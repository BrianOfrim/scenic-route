import { bauhausFrame, bauhausPalettes, prepareBauhaus } from "./bauhaus";
import { minimalPaletteNames, minimalPalettes, prepareMinimal } from "./minimal";
import { palettes, prepareModernist, proceduralPaletteNames } from "./modernist";
import type { Captions, MapInput } from "./map";
import { styleById } from "../styles";

export const PROCEDURAL_MODEL = "procedural";

export type ProceduralExtent = { kind: "all" } | { kind: "corridor" | "ends"; corridorM: number }
  | { kind: "ring"; ring: [number, number][] };

export const themes = {
  bauhaus: { label: styleById("bauhaus").label, palettes: bauhausPalettes, defaultPalette: "primary", names: { primary: "Primary" }, frame: bauhausFrame },
  modernist: { label: styleById("modernist").label, palettes, defaultPalette: "studio", names: proceduralPaletteNames, frame: undefined },
  swiss: { label: styleById("swiss").label, palettes: minimalPalettes, defaultPalette: "red", names: minimalPaletteNames, frame: undefined },
} as const;
export type Theme = keyof typeof themes;
export type Palette = keyof typeof palettes | keyof typeof minimalPalettes | keyof typeof bauhausPalettes;

export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && Object.hasOwn(themes, value);
}

export function paletteChoices(theme: Theme) {
  const names: Record<string, string> = themes[theme].names;
  return (Object.keys(themes[theme].palettes) as Palette[]).map(id => ({
    id, label: names[id],
  }));
}

function checkedRenderer<P extends Palette>(palettes: Record<P, unknown>, render: (palette: P, captions: Captions) => string, label: string) {
  return (palette: Palette, captions: Captions) => {
    if (!Object.hasOwn(palettes, palette)) throw new Error(`Invalid ${label} palette`);
    return render(palette as P, captions);
  };
}

export function preparePoster(theme: Theme, input: MapInput) {
  const { label } = themes[theme];
  switch (theme) {
    case "bauhaus": return checkedRenderer(bauhausPalettes, prepareBauhaus(input), label);
    case "swiss": return checkedRenderer(minimalPalettes, prepareMinimal(input), label);
    case "modernist": return checkedRenderer(palettes, prepareModernist(input), label);
  }
}
