import { PaletteChips } from "../PaletteChips";
import { paletteChoices, themes, type Palette, type Theme } from "./themes";
import { titleLayouts, type TitleLayout } from "./titleLayouts";

const layoutNames: Record<TitleLayout, string> = {
  "wide-headline": "Wide headline", "centered-stack": "Centered stack", "corner-stack": "Corner stack",
};

export function ProceduralOptions({ theme, selected, layout, togglePalette, setLayout }: {
  theme: Theme;
  selected: Palette[]; layout: TitleLayout; togglePalette: (id: Palette) => void; setLayout: (value: TitleLayout) => void;
}) {
  return <>
    <div className="subheading">Palette</div>
    <PaletteChips label={`${themes[theme].label} palettes`} choices={paletteChoices(theme)} selected={selected} onToggle={togglePalette}/>
    <label className="poster-field">Title layout
      <select value={layout} onChange={e => setLayout(e.target.value as TitleLayout)}>
        {titleLayouts.map(id => <option key={id} value={id}>{layoutNames[id]}</option>)}
      </select>
    </label>
  </>;
}
