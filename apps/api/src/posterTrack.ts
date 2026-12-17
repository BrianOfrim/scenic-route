import { remapTrackBreaks } from "./trackSegments";
import { parseLatLng, parseNumberArray, type ActivityRow } from "./activities";
import { findStopIndexes, simplifyTrack } from "./geo";
import { clampCrop, sliceTrackBreaks } from "../../web/src/poster/crop";

type TrackData = Pick<ActivityRow, "latlng" | "route_breaks" | "time" | "velocity">;

// Editor crop indexes refer to this sampled track. Stops and both sides of
// segment breaks can add points, so a proportional conversion isn't sufficient.
export function posterTrack(activity: TrackData) {
  const latlng = parseLatLng(activity.latlng);
  const routeBreaks = parseNumberArray(activity.route_breaks ?? null);
  const stops = findStopIndexes(latlng, parseNumberArray(activity.time), parseNumberArray(activity.velocity));
  const simplified = simplifyTrack(latlng, 1200, [...stops, ...routeBreaks, ...routeBreaks.map(index => index - 1)]);
  return {
    latlng, simplified,
    routeBreaks: remapTrackBreaks(routeBreaks, simplified.indexes),
    stops: stops.map(index => simplified.indexes.indexOf(index)).filter(index => index >= 0),
  };
}

export function cropPosterTrack(track: ReturnType<typeof posterTrack>, start: number, end: number) {
  const { simplified: { points }, routeBreaks } = track;
  const [lo, hi] = clampCrop(points.length, start, end);
  return {
    lo, hi,
    route: points.slice(lo, hi + 1),
    breaks: sliceTrackBreaks(routeBreaks, points.length, lo, hi),
  };
}
