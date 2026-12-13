import { PaletteChips } from "../PaletteChips";
import { paletteChoices, themes, type Palette, type Theme } from "./themes";

export function ProceduralOptions({ theme, selected, togglePalette }: {
  theme: Theme;
  selected: Palette[];
  togglePalette: (id: Palette) => void;
}) {
  const choices = paletteChoices(theme);
  return <>
    <div className="subheading">Palette</div>
    {choices.length === 1 ? <span>{choices[0].label}</span> :
      <PaletteChips label={`${themes[theme].label} palettes`} choices={choices} selected={selected} onToggle={togglePalette}/>}
    <p className="muted">Title layouts are shuffled automatically.</p>
  </>;
}
