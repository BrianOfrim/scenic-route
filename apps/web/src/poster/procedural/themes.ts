import { minimalPalettes, prepareMinimal } from "./minimal";
import { palettes, prepareModernist, proceduralPaletteNames } from "./modernist";
import type { Captions, MapInput } from "./map";
import { paletteChoiceLabel, styleById } from "../styles";

export const PROCEDURAL_MODEL = "procedural";

export type ProceduralExtent = { kind: "all" } | { kind: "corridor" | "ends"; corridorM: number }
  | { kind: "ring"; ring: [number, number][] };

export const themes = {
  modernist: { label: styleById("modernist").label, palettes, defaultPalette: "studio" },
  swiss: { label: styleById("swiss").label, palettes: minimalPalettes, defaultPalette: "red" },
} as const;
export type Theme = keyof typeof themes;
export type Palette = keyof typeof palettes | keyof typeof minimalPalettes;

export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && Object.hasOwn(themes, value);
}

export function paletteChoices(theme: Theme) {
  const names: Record<string, string> = theme === "modernist" ? proceduralPaletteNames : {};
  return (Object.keys(themes[theme].palettes) as Palette[]).map(id => ({
    id, label: names[id] ?? paletteChoiceLabel(styleById(theme), id),
  }));
}

export function preparePoster(theme: Theme, input: MapInput) {
  if (theme === "swiss") {
    const render = prepareMinimal(input);
    return (palette: Palette, captions: Captions) => {
      if (!Object.hasOwn(minimalPalettes, palette)) throw new Error("Invalid Minimal palette");
      return render(palette as keyof typeof minimalPalettes, captions);
    };
  }
  const render = prepareModernist(input);
  return (palette: Palette, captions: Captions) => {
    if (!Object.hasOwn(palettes, palette)) throw new Error("Invalid Modernist palette");
    return render(palette as keyof typeof palettes, captions);
  };
}
