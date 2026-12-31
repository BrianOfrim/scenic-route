import { ComposerLoading } from "../poster/ComposerControls";
import { DEFAULT_ASPECT_RATIO } from "../poster/grounding/renderSchematic";
import { EndpointMarkers } from "./EndpointMarkers";
import type { Endpoints } from "./artwork";
import { createPortal } from "react-dom";
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from "react";
import { createScene, visibility } from "./scene";
import { frame, project, raster, type Frame } from "./terrain";
import { loadRegions } from "./surroundings";
import { defaults } from "./nature";
import { treatments } from "./routeInk";
import {
  formats,
  lettering,
  type ArtStyle,
  type Finish,
  type Format,
  type Perspective,
} from "./artwork";

import { fetchPerspectiveTrack } from "../api";

type Scene = ReturnType<typeof createScene>;
export type Capture = {
  reference: string;
  mask: string;
  camera: Perspective["camera"];
  format: Format;
};
export type LiveCamera = { capture: () => Capture };
export function AlpineCamera({
  stage,
  activityId,
  crop,
  initial,
  ref,
  finish,
  style,
  onReady,
  busy,
}: {
  stage: HTMLElement;
  activityId: number;
  crop: number[];
  initial?: Capture;
  ref: Ref<LiveCamera>;
  finish: Finish;
  style: ArtStyle;
  onReady: (ready: boolean) => void;
  busy: boolean;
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
  const sameCrop = initial?.camera.crop.every((value, i) => value === crop[i]);
  const [endpoints, setEndpoints] = useState<Endpoints>();
  const [format, setFormat] = useState<Format>(
    initial?.format ?? DEFAULT_ASPECT_RATIO,
  );
  const [mode, setMode] = useState<Perspective["camera"]["visibility"]>(
    initial?.camera.visibility ?? "Ghosted",
  );
  const [height, setHeight] = useState(initial?.camera.height ?? 1);
  const [angle, setAngle] = useState("Hero");
  const [moving, setMoving] = useState(false);
  const [inspection, setInspection] = useState<{
    clipped: boolean;
    occlusion: number;
  }>();
  const [auto, setAuto] = useState<"Top" | "Bottom">("Top");
  const [width, pixelsHigh] = formats[format];
  const svg = lettering(finish, width, pixelsHigh, auto);
  useEffect(() => {
    onReady(!!loaded && !!shots.length && !error);
    return () => onReady(false);
  }, [loaded, shots, error, onReady]);
  useEffect(() => {
    loaded?.scene.previewRoute(finish.showRoute ? treatments[style][0] : null);
  }, [loaded, style, finish.showRoute]);
  useEffect(() => {
    const controller = new AbortController(),
      signal = controller.signal;
    let scene: Scene | undefined;
    let timer = 0;
    function onView() {
      if (scene) setEndpoints(scene.endpoints());
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!scene || signal.aborted) return;
        const view = scene.cameraState();
        setAuto(view.titleAtTop ? "Top" : "Bottom");
        setInspection(view);
      }, 150);
    }
    const container = host.current!;
    setError("");
    setLoaded(undefined);
    setEndpoints(undefined);
    setInspection(undefined);
    setShots([]);
    async function load() {
      const track = await fetchPerspectiveTrack(activityId, crop, signal);
      if (initial && sameCrop && initial.camera.revision !== track.revision)
        throw new Error(
          "This activity has changed. Start a new image to use the updated GPS track.",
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
        onView,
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
      window.clearTimeout(timer);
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
        sameCrop &&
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
  useImperativeHandle(
    ref,
    () => ({
      capture() {
        if (!loaded || error) throw new Error("Wait for the terrain to load.");
        const { scene, frame: f } = loaded;
        const { position, target, endpoints } = scene.cameraState(true);
        const { terrain, route } = scene.captureArtwork();
        const pixels = route
          .getContext("2d")!
          .getImageData(0, 0, route.width, route.height).data;
        if (!pixels.some((value, i) => i % 4 === 3 && value > 0))
          throw new Error(
            "No route is visible. Adjust the camera before generating.",
          );
        const reference = terrain.toDataURL("image/jpeg", 0.95);
        const mask = route.toDataURL();
        if (reference === "data:," || mask === "data:,")
          throw new Error("Could not capture this view.");
        return {
          format,
          camera: {
            endpoints,
            position,
            target,
            height,
            visibility: mode,
            crop,
            revision: loaded.revision,
            center: [f.cx, f.cy],
            span: f.width,
          },
          reference,
          mask,
        };
      },
    }),
    [loaded, error, format, height, mode, crop],
  );
  return (
    <>
      {createPortal(
        <div
          className="ps-stage"
          inert={busy}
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
          {!loaded && !error && (
            <ComposerLoading>Loading terrain…</ComposerLoading>
          )}
          {loaded && (
            <EndpointMarkers
              finish={finish}
              endpoints={endpoints}
              width={width}
              height={pixelsHigh}
            />
          )}
          {loaded && svg && (
            <img
              alt=""
              className="ps-live-type"
              src={
                "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)
              }
            />
          )}
        </div>,
        stage,
      )}
      <div className="panel-block">
        <fieldset className="ps-controls" disabled={busy}>
          <div className="eyebrow">Camera</div>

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
                  <option value="3:4">Portrait · 3:4</option>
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
          {inspection?.clipped ? (
            <p role="alert">Part of your route is outside the frame.</p>
          ) : (
            inspection &&
            inspection.occlusion > 0.25 &&
            mode !== "Always visible" && (
              <p role="alert">
                Terrain hides over a quarter of the route. Try Overview or
                Always visible.
              </p>
            )
          )}
        </fieldset>
      </div>
    </>
  );
}
