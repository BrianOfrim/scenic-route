import { projectorForBbox, type BboxCorners } from "./mapFrame";
import { canvasSize, drawGpsTrack, drawRouteEndMarkers, type RenderSchematicOptions } from "./renderSchematic";

export type BackgroundScene = RenderSchematicOptions & { bbox: BboxCorners; aspectRatio: string };

export function backgroundMap(scene: BackgroundScene): RenderSchematicOptions {
  return {
    bbox: scene.bbox, aspectRatio: scene.aspectRatio, ways: scene.ways, latlng: [],
    layers: { ...scene.layers, labels: false, route: false, routeMarkers: false },
  };
}

/** Give the model a text placement hint without sending the track. */
export function overlayTitleArea(scene: BackgroundScene) {
  const { width, height } = canvasSize(scene.aspectRatio);
  const project = projectorForBbox(scene.bbox, width, height);
  const regions = [
    ["top", 0, 1], ["bottom", 0, 1],
    ["top left", 0, 0.55], ["top right", 0.45, 1],
    ["bottom left", 0, 0.55], ["bottom right", 0.45, 1],
  ] as const;
  const points = scene.latlng.map(([lat, lng]) => project(lng, lat));
  let best = "top", score = -1;
  for (const [name, left, right] of regions) {
    let space = 0.33;
    for (const [x, y] of points) {
      if (x / width < left || x / width > right) continue;
      space = Math.min(space, name.startsWith("top") ? y / height : 1 - y / height);
    }
    const area = space * (right - left);
    if (area > score) {
      best = name;
      score = area;
    }
  }
  return best;
}

export function paintTrack(ctx: CanvasRenderingContext2D, scene: BackgroundScene, color: string, weight: number, halo: boolean) {
  // Fit once in reference pixels. Model outputs can round either dimension independently.
  const { width, height } = canvasSize(scene.aspectRatio);
  const project = projectorForBbox(scene.bbox, width, height);
  const points = scene.latlng.map(([lat, lng]) => project(lng, lat));
  if (points.length < 2) return;
  ctx.save();
  ctx.scale(ctx.canvas.width / width, ctx.canvas.height / height);
  drawGpsTrack(ctx, points, points.map(() => color), scene.routeBreaks, weight / 6, halo);
  const mode = scene.layers?.routeMarkers;
  if (mode) drawRouteEndMarkers(ctx, points[0], points[points.length - 1], mode, Math.max(1, weight / 6));
  ctx.restore();
}
