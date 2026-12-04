import { PaletteChips } from "../PaletteChips";
import { useEffect, useRef, useState } from "react";
import { palettes, renderModernist, titleOnRight, type Palette } from "./modernist";
import { fitTitle, titleLayouts, type TitleLayout } from "./titleLayouts";

const paletteNames: Record<Palette, string> = {
  studio: "Studio", pool: "Pool", cobalt: "Cobalt", "de-stijl": "De Stijl", ember: "Ember",
  "light-rising": "Light Rising", "green-proof": "Green Proof",
};
const layoutNames: Record<TitleLayout, string> = {
  "wide-headline": "Wide headline", "centered-stack": "Centered stack", "corner-stack": "Corner stack",
};

const paletteChoices = (Object.keys(palettes) as Palette[]).map(id => ({ id, label: paletteNames[id] }));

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

type Inputs = Omit<Parameters<typeof renderModernist>[0], "palette" | "titleBlock">;
type Print = { palette: Palette; svg: string; png: string; name: string };

function releasePrints(prints: Print[]) {
  for (const print of prints) {
    URL.revokeObjectURL(print.svg);
    URL.revokeObjectURL(print.png);
  }
}

async function rasterize(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 1600;
  canvas.height = 2400;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("PNG export requires canvas support.");
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob =>
    blob ? resolve(blob) : reject(new Error("Could not export the PNG.")), "image/png"));
}

export function ProceduralGenerate({ input, selected, layout, disabled }: {
  input: Inputs; selected: Palette[]; layout: TitleLayout; disabled: boolean;
}) {
  const [prints, setPrints] = useState<Print[]>([]);
  const [activePalette, setActivePalette] = useState<Palette>("studio");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const mounted = useRef(false);
  const print = prints.find(item => item.palette === activePalette);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (!prints.length) return;
    dialog.current?.showModal();
    return () => releasePrints(prints);
  }, [prints]);

  async function generate() {
    setBusy(true);
    setError("");
    const rendered: Print[] = [];
    const failed: string[] = [];
    try {
      const ctx = document.createElement("canvas").getContext("2d");
      if (!ctx) throw new Error("Poster generation requires canvas support.");
      ctx.font = '700 80px "Helvetica Neue", Arial, sans-serif';
      const titleBlock = await fitTitle(input.title, layout, layout === "corner-stack" && titleOnRight(input.route),
        text => ctx.measureText(text).width);
      for (const palette of selected) {
        if (!mounted.current) break;
        let svgUrl = "";
        try {
          const svg = renderModernist({ ...input, palette, titleBlock });
          svgUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
          const png = await rasterize(svgUrl);
          rendered.push({ palette, svg: svgUrl, png: URL.createObjectURL(png),
            name: [input.title || "Modernist", palette, layout].join("-") });
          svgUrl = "";
        } catch {
          failed.push(paletteNames[palette]);
        } finally {
          if (svgUrl) URL.revokeObjectURL(svgUrl);
        }
      }
      if (!mounted.current) {
        releasePrints(rendered);
        return;
      }
      if (rendered.length) {
        setActivePalette(rendered[0].palette);
        setPrints(rendered);
      }
      if (failed.length) setError(`Could not generate these palettes: ${failed.join(", ")}.`);
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : "Could not generate the poster.");
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  return <>
    <button className="button" type="button" disabled={disabled || busy || !selected.length} onClick={() => void generate()}>
      {busy ? "Rendering…" : selected.length > 1 ? `Generate ${selected.length} Modernist posters` : "Generate Modernist poster"}
    </button>
    {error && !print && <p role="alert" className="error">{error}</p>}
    {print && <dialog ref={dialog} aria-label="Modernist poster preview" onClose={() => setPrints([])}>
      {prints.length > 1 && <PaletteChips label="Preview palette"
        choices={prints.map(item => ({ id: item.palette, label: paletteNames[item.palette] }))}
        selected={[activePalette]} onToggle={setActivePalette}/>}
      {error && <p role="alert" className="error">{error}</p>}
      <img src={print.png} alt={print.name} style={{display:"block", maxWidth:"80vw", maxHeight:"70vh", margin:"0 auto 12px"}}/>
      <div className="poster-actions">
        <a className="button" href={print.png} download={print.name + ".png"}>Download PNG</a>
        <a className="text-btn" href={print.svg} download={print.name + ".svg"}>Download SVG</a>
        <button type="button" className="text-btn" onClick={() => dialog.current?.close()}>Close</button>
      </div>
    </dialog>}
  </>;
}
