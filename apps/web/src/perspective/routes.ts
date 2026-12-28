import { parkMask, tileTemplate } from "./parks";
import { loadRegions } from "./surroundings";
import { imageSize, raster, readTrack } from "./terrain";

const files = import.meta.glob<string>(
  [
    "../../../../examples/canadian-routes/*.gpx",
    "../../../../data/perspective-lab/*.gpx",
  ],
  {
    query: "?raw",
    import: "default",
  },
);

const samples = [
  {
    id: "parks-big-beehive",
    name: "Big Beehive",
    place: "Banff • Alberta",
    km: "2.7",
  },
  {
    id: "icefields-parkway",
    name: "Icefields Parkway",
    place: "Canadian Rockies • Alberta",
    km: "228",
  },
  {
    id: "cabot-trail",
    name: "Cabot Trail",
    place: "Cape Breton • Nova Scotia",
    km: "294",
  },
  {
    id: "ottawa-rideau-canal-west",
    name: "Rideau Canal Western Pathway",
    place: "Ottawa • Ontario",
    km: "8.1",
  },
];

export const routes = Object.entries(files)
  .map(([path, load]) => {
    const id = path
      .split("/")
      .at(-1)!
      .replace(/\.gpx$/, "");
    const sample = samples.find((r) => r.id === id);
    const local = path.includes("/data/perspective-lab/");
    return {
      id,
      load,
      name: local ? id : (sample?.name ?? id.replaceAll("-", " ")),
      place: local ? "Local activity" : (sample?.place ?? "Canada"),
      km: sample?.km,
      local,
      parks: id.startsWith("parks-"),
      order: sample
        ? samples.indexOf(sample)
        : samples.length + (local ? 0 : 1),
    };
  })
  .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

export type Route = (typeof routes)[number];

export async function loadLandscape(track: Route, signal: AbortSignal) {
  const frame = readTrack(await track.load());
  signal.throwIfAborted();
  const tiles = frame.meters <= 10000 ? tileTemplate(signal) : undefined;
  const [heights, image, parkMap, regions] = await Promise.all([
    raster(frame, false, signal),
    raster(frame, true, signal),
    tiles
      ? parkMask(frame, imageSize, signal, tiles).catch(() => undefined)
      : undefined,
    loadRegions(frame, signal, tiles).catch(() => undefined),
  ]);
  signal.throwIfAborted();
  return {
    frame,
    heights,
    image,
    parkMap,
    regions,
    name:
      track.order < samples.length || track.local
        ? track.name
        : frame.name || track.name,
    km: track.km ?? frame.km,
  };
}
