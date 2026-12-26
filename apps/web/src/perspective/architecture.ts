import * as T from "three";

type Photo = Pick<ImageData, "data" | "width" | "height">;

// Triangle centroids stay inside concave footprints and avoid courtyard holes.
// Reject tree cover and deep shadow. Keep some palette colour for tiny roofs.
export function roofColour(
  photo: Photo,
  points: T.Vector2[],
  faces: number[][],
  fallback: T.Color,
) {
  let r = 0,
    g = 0,
    b = 0,
    total = 0;
  for (const [i, j, k] of faces) {
    const a = points[i],
      c = points[j],
      d = points[k];
    const x = Math.floor((0.5 + (a.x + c.x + d.x) / 6) * photo.width);
    const y = Math.floor((0.5 - (a.y + c.y + d.y) / 6) * photo.height);
    if (x < 0 || y < 0 || x >= photo.width || y >= photo.height) continue;
    const offset = 4 * (y * photo.width + x);
    const red = photo.data[offset],
      green = photo.data[offset + 1],
      blue = photo.data[offset + 2];
    if (
      !photo.data[offset + 3] ||
      green > Math.max(red, blue) + 6 ||
      red + green + blue < 100
    )
      continue;
    const weight = Math.abs(
      (c.x - a.x) * (d.y - a.y) - (d.x - a.x) * (c.y - a.y),
    );
    r += red * weight;
    g += green * weight;
    b += blue * weight;
    total += weight;
  }
  if (!total) return fallback;
  const sample = new T.Color().setRGB(
    r / total / 255,
    g / total / 255,
    b / total / 255,
    T.SRGBColorSpace,
  );
  const pixels = (total * photo.width * photo.height) / 8;
  return fallback.clone().lerp(sample, Math.min(0.78, 0.25 + pixels * 0.045));
}

const walls = [
  0xad7159, 0x925c48, 0xbe8b73, 0xb1b4ac, 0xdbcebb, 0xb9c4c3, 0xc2b497,
  0xcac4b6, 0x9fa5a1,
].map((c) => new T.Color(c));
export function facadeColour(
  tag: string | undefined,
  style: number,
  seed: number,
) {
  const base = walls[style * 3 + (seed % 3)];
  if (!tag) return base;
  const value = tag.trim().toLowerCase();
  if (
    !/^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(value) &&
    !Object.hasOwn(T.Color.NAMES, value)
  )
    return base;
  return new T.Color(value).lerp(base, 0.32);
}

// The fragment footprint in local coordinates controls detail at both screen
// and export resolution. No per-window geometry or individual texture loads.
export function finishBuildings(material: T.MeshStandardMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "attribute vec4 surfaceDetail; varying vec4 detail;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n detail=surfaceDetail;",
      );
    shader.fragmentShader =
      "varying vec4 detail;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `
      #include <color_fragment>
      vec2 uvLocal=detail.xy;
      vec2 footprint=fwidth(uvLocal);
      float pixel=max(footprint.x,footprint.y);
      vec3 paint=diffuseColor.rgb;
      if(detail.z<0.0){
        // Roof coordinates in metres, aligned to a long footprint edge.
        float closeUp=1.0-smoothstep(.09,.44,pixel);
        if(detail.z > -1.5){
          vec2 tile=uvLocal*vec2(1.8,3.3);
          tile.x+=.5*mod(floor(tile.y),2.);
          vec2 edge=fract(tile);
          float seam=step(edge.y,.1)+step(edge.x,.04)*.45;
          paint*=1.+closeUp*(.075*(edge.y-.5)-.19*seam);
        }else{
          vec2 sheet=fract(uvLocal/3.);
          paint*=1.-.14*closeUp*step(min(sheet.x,sheet.y),.035);
          if(detail.z < -2.5){
            vec2 grid=uvLocal/vec2(16.,13.)+.47;
            vec2 jitter=fract(sin(mat2(73.1,21.7,41.3,18.5)*floor(grid))*453.7);
            vec2 vent=abs(fract(grid)-.25-.5*jitter);
            float fade=(1.-smoothstep(.6,2.,pixel))*step(.62,jitter.x);
            float casing=step(vent.x,.10)*step(vent.y,.076);
            paint=mix(paint,vec3(.53,.51,.46),casing*fade);
            paint*=1.-.6*fade*step(length(vent),.047);
          }
        }
      }else {
        // One UV cell per bay and storey. Brick, siding and glazed offices
        // share a material, and subpixel windows blend into the wall colour.
        float fade=1.-smoothstep(.11,.55,pixel);
        vec2 cell=fract(uvLocal);
        bool office=detail.z>1.5;
        float fine=1.-smoothstep(.018,.09,pixel);
        vec2 masonry=uvLocal*vec2(10.,18.);
        masonry.x+=mod(floor(masonry.y),2.)*.5;
        float mortar=step(fract(masonry.y),.12);
        if(detail.z<.5) mortar=max(mortar,step(fract(masonry.x),.06));
        paint*=1.+fine*mortar*(detail.z<.5?.2:-.16);
        vec2 pane=abs(cell-.5);
        bool door=detail.w>0. && uvLocal.x<1. && uvLocal.y<1.;
        vec2 size=office?vec2(.398,.33):vec2(.22,.24);
        if(door){size=vec2(.19,.34);pane.y=abs(cell.y-.34);}
        vec2 dist=pane-size;
        float edge=max(dist.x,dist.y);
        float trim=1.-smoothstep(.015,.05,edge);
        float glass=1.-smoothstep(-.025,.005,edge);
        vec3 tint=mix(vec3(.035,.058,.073),vec3(.16,.24,.27),cell.y);
        if(door)tint=vec3(.087,.063,.042);
        if(cell.y>.62 && !door)tint*=.65;
        if(pane.x<.018 && !door)tint+=.13*fine;
        vec3 face=mix(paint,vec3(.59,.55,.46),trim*.65);
        face=mix(face,tint,glass);
        if(uvLocal.y<0.)face=paint*.71;
        paint=mix(paint*(office?.70:.88),face,fade);
      }
      diffuseColor.rgb=paint;
    `,
      );
  };
}
