import { useEffect, useRef, useState } from "react";
import { generatePosterBackground } from "../api";
import { overlayTitleArea, backgroundMap, paintTrack, type BackgroundScene } from "./grounding/background";
import { renderSchematicDataUrl } from "./grounding/renderSchematic";

type Props = {
  scene: BackgroundScene;
  plan: { style: { label: string } };
  ready: boolean;
  satellite: () => Promise<string | null>;
};

export function BackgroundPreview({ scene, plan, ready, satellite }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [preview, setPreview] = useState<{ image: HTMLImageElement; frame: BackgroundScene; caption: string }>();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [color, setColor] = useState("#e53d26");
  const [weight, setWeight] = useState(6);
  const [halo, setHalo] = useState(true);
  const [visible, setVisible] = useState(true);

  async function render(generate: boolean) {
    setWorking(true);
    setError("");
    try {
      const map = renderSchematicDataUrl(backgroundMap(scene));
      let src = map;
      let caption = "Schematic";
      if (generate) {
        const photo = await satellite();
        const references = photo ? [map, photo] : [map];
        src = (await generatePosterBackground(references, plan, overlayTitleArea(scene))).image;
        caption = `Muse 2 · ${plan.style.label} · schematic${photo ? " + satellite" : " only"}`;
      }
      const image = new Image();
      image.src = src;
      await image.decode();
      // Keep the original crop and breaks even if the editor changes during generation.
      setPreview({ image, frame: { ...scene, ways: undefined }, caption });
      setVisible(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not render the preview.");
    } finally {
      setWorking(false);
    }
  }

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!preview || !ctx) return;
    ctx.canvas.width = preview.image.naturalWidth;
    ctx.canvas.height = preview.image.naturalHeight;
    ctx.drawImage(preview.image, 0, 0);
    if (visible) paintTrack(ctx, preview.frame, color, weight, halo);
  }, [preview, visible, color, weight, halo]);

  function download() {
    if (!canvas.current) return;
    const link = document.createElement("a");
    link.download = visible ? "scenic-route.png" : "background.png";
    link.href = canvas.current.toDataURL();
    link.click();
  }

  return <details style={{ marginBlock: 16 }}>
    <summary>GPS overlay preview</summary>
    <p className="muted">Uses the first AI selection ({plan.style.label}) and current crop. Uses your poster text and layout settings. No gallery save. Download before leaving.</p>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      <button type="button" disabled={!ready || working} onClick={() => render(false)}>Check schematic</button>
      <button type="button" disabled={!ready || working} onClick={() => render(true)}>Generate Muse 2 poster (1 image)</button>
    </div>
    {!ready && <p className="muted">Waiting for visible map features and a GPS track.</p>}
    {working && <p role="status">Preparing poster…</p>}
    {error && <p role="alert">{error}</p>}
    {preview && <>
      <p className="muted">{preview.caption}</p>
      <canvas ref={canvas} style={{ width: "100%", height: "auto" }} aria-label="Poster preview" />
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <label><input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)} /> GPS route</label>
        <label><input type="checkbox" checked={halo} onChange={e => setHalo(e.target.checked)} /> White outline</label>
        <input aria-label="Route color" type="color" value={color} onChange={e => setColor(e.target.value)} />
        <label>Width <input type="range" min="1" max="16" value={weight} onChange={e => setWeight(Number(e.target.value))} /></label>
        <button type="button" onClick={download}>Download PNG</button>
      </div>
    </>}
  </details>;
}
