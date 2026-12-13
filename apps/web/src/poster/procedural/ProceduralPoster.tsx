import { PaletteChips } from "../PaletteChips";
import { palettes, proceduralPaletteNames, type Palette } from "./modernist";
import { titleLayouts, type TitleLayout } from "./titleLayouts";

const layoutNames: Record<TitleLayout, string> = {
  "wide-headline": "Wide headline", "centered-stack": "Centered stack", "corner-stack": "Corner stack",
};

const paletteChoices = (Object.keys(palettes) as Palette[]).map(id => ({ id, label: proceduralPaletteNames[id] }));

export function ProceduralOptions({ selected, layout, togglePalette, setLayout }: {
  selected: Palette[]; layout: TitleLayout; togglePalette: (id: Palette) => void; setLayout: (value: TitleLayout) => void;
}) {
  return <>
    <div className="subheading">Palette</div>
    <PaletteChips label="Modernist palettes" choices={paletteChoices} selected={selected} onToggle={togglePalette}/>
    <label className="poster-field">Title layout
      <select value={layout} onChange={e => setLayout(e.target.value as TitleLayout)}>
        {titleLayouts.map(id => <option key={id} value={id}>{layoutNames[id]}</option>)}
      </select>
    </label>
  </>;
}
