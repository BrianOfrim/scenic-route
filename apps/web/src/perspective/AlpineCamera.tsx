import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { createScene, visibility } from "./scene";
import { frame, project, raster, type Frame } from "./terrain";
import { loadRegions } from "./surroundings";
import { defaults } from "./nature";
import { formats, type Format, type Perspective } from "./artwork";

import { fetchPerspectiveTrack } from "../api";

type Scene = ReturnType<typeof createScene>;
export type Capture = {
  reference: string;
  mask: string;
  camera: Perspective["camera"];
  format: Format;
  warning: string;
};
export function AlpineCamera({
  stage,
  activityId,
  crop,
  initial,
  onCapture,
  onBack,
}: {
  stage: HTMLElement;
  activityId: number;
  crop: number[];
  initial?: Capture;
  onCapture: (capture: Capture) => void;
  onBack?: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<{
    scene: Scene;
    frame: Frame;
    revision: string;
  }>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [shots, setShots] = useState<ReturnType<Scene["scout"]>>([]);
  const [format, setFormat] = useState<Format>(initial?.format ?? "2:3");
  const [mode, setMode] = useState<Perspective["camera"]["visibility"]>(
    initial?.camera.visibility ?? "Ghosted",
  );
  const [height, setHeight] = useState(initial?.camera.height ?? 1);
  const [angle, setAngle] = useState("Hero");
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    const controller = new AbortController(),
      signal = controller.signal;
    let scene: Scene | undefined;
    const container = host.current!;
    setError("");
    setLoaded(undefined);
    async function load() {
      const track = await fetchPerspectiveTrack(activityId, crop, signal);
      if (initial && initial.camera.revision !== track.revision)
        throw new Error(
          "This activity has changed. Start a new poster to use the updated GPS track.",
        );
      if (
        track.points.length < 2 ||
        track.points.some(
          ([lat, lon]) =>
            !Number.isFinite(lat) ||
            !Number.isFinite(lon) ||
            Math.abs(lat) > 85 ||
            Math.abs(lon) > 180,
        )
      )
        throw new Error(
          "This selection needs a valid GPS track within the terrain map.",
        );
      const f = frame(
        track.points.map(([lat, lon]) => project(lon, lat)),
        track.breaks,
      );
      if (
        f.meters < 5 ||
        f.width > 0.5 ||
        f.cy - f.width / 2 <= 0 ||
        f.cy + f.width / 2 >= 1
      )
        throw new Error(
          "Choose a smaller region or a longer GPS segment for this view.",
        );
      const [h, photo, regions] = await Promise.all([
        raster(f, false, signal),
        raster(f, true, signal),
        loadRegions(f, signal),
      ]);
      signal.throwIfAborted();
      scene = createScene(
        container,
        f,
        h,
        photo,
        () => {},
        undefined,
        regions,
        undefined,
        true,
      );
      setLoaded({ scene, frame: f, revision: track.revision });
    }
    load().catch((e) => {
      if (!signal.aborted)
        setError(e instanceof Error ? e.message : "Terrain unavailable.");
    });
    return () => {
      controller.abort();
      scene?.dispose();
    };
  }, [activityId, crop, initial, retry]);
  useEffect(() => {
    if (!loaded) return;
    loaded.scene.apply({
      style: "Alpine",
      height,
      mode,
      layers: defaults,
      osm: false,
      opacity: 0,
    });
  }, [loaded, height, mode]);
  useEffect(() => {
    if (!loaded) return;
    const { scene } = loaded,
      [width, h] = formats[format];
    try {
      scene.setAspect(width / h);
      const views = scene
        .scout()
        .filter((s) => ["Hero", "Dramatic", "Atlas"].includes(s.name));
      setShots(views);
      const first = views.find((s) => s.name === angle) ?? views[0];
      if (
        initial &&
        initial.format === format &&
        initial.camera.height === height &&
        !moving
      ) {
        scene.restore(initial.camera);
        setAngle("Manual");
      } else if (first) {
        scene.fly(first);
        setAngle(first.name);
      }
    } catch {
      setError("This track could not be framed. Try another crop.");
    }
  }, [loaded, format, height]);
  function capture() {
    if (!loaded) return;
    try {
      const { scene, frame: f } = loaded;
      const { position, target, clipped, occlusion } = scene.cameraState();
      const { terrain, route } = scene.captureArtwork();
      onCapture({
        format,
        camera: {
          position,
          target,
          height,
          visibility: mode,
          crop,
          revision: loaded.revision,
          center: [f.cx, f.cy],
          span: f.width,
        },
        reference: terrain.toDataURL("image/jpeg", 0.95),
        mask: route.toDataURL(),
        warning: clipped
          ? "Part of your route is outside this frame. Adjust the camera to include it."
          : occlusion > 0.25 && mode !== "Always visible"
            ? "Terrain hides over a quarter of the route. Try Overview or Always visible."
            : "",
      });
    } catch {
      setError(
        "The camera could not capture this view. Try a different format.",
      );
    }
  }
  return (
    <>
      {createPortal(
        <div
          className="ps-stage"
          ref={host}
          onPointerDown={() => {
            setMoving(true);
            setAngle("Manual");
          }}
          onWheel={() => {
            setMoving(true);
            setAngle("Manual");
          }}
        >
          {!loaded && !error && <span>Loading terrain…</span>}
        </div>,
        stage,
      )}
      <div className="poster-body ps-body">
        <div className="eyebrow">Camera</div>
        <div className="ps-controls">
          {error ? (
            <>
              <p role="alert">{error}</p>
              <button onClick={() => setRetry(retry + 1)}>Retry terrain</button>
            </>
          ) : (
            <>
              <label>
                Format
                <select
                  value={format}
                  onChange={(e) => {
                    setMoving(true);
                    setFormat(e.target.value as Format);
                  }}
                >
                  <option value="2:3">Portrait · 2:3</option>
                  <option value="1:1">Square · 1:1</option>
                  <option value="3:2">Landscape · 3:2</option>
                </select>
              </label>
              <div className="ps-choices">
                {shots.map((s) => (
                  <button
                    key={s.name}
                    aria-pressed={s.name === angle}
                    onClick={() => {
                      setMoving(true);
                      loaded?.scene.fly(s);
                      setAngle(s.name);
                    }}
                  >
                    {s.name === "Atlas" ? "Overview" : s.name}
                  </button>
                ))}
              </div>
              <small>
                Drag to rotate. Pinch or scroll to zoom. Use two fingers or
                right-drag to pan.
              </small>
              <label>
                Route visibility
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as typeof mode)}
                >
                  {visibility.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                Terrain height · {height.toFixed(1)}×
                <input
                  type="range"
                  min=".5"
                  max="3"
                  step=".1"
                  value={height}
                  onChange={(e) => {
                    setMoving(true);
                    setHeight(Number(e.target.value));
                  }}
                />
              </label>
            </>
          )}
          <small>
            Mapzen Terrain · AWS · NRCan &amp; other sources · World Imagery ©
            Esri, Maxar, Earthstar Geographics and the GIS User Community
          </small>
        </div>
      </div>
      <footer className="poster-footer sheet-from-half ps-camera-actions">
        {onBack && (
          <button className="text-btn" onClick={onBack}>
            Back to poster
          </button>
        )}
        {!error && (
          <button
            className="button ps-primary"
            disabled={!loaded || !shots.length}
            onClick={capture}
          >
            Use this view
          </button>
        )}
      </footer>
    </>
  );
}
