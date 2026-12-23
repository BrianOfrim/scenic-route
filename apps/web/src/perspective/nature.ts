import * as T from "three";
import { divisions } from "./terrain";

export const details = {
  imagery: "Satellite imagery",
  water: "Water",
  canopy: "Forest canopy",
  rocks: "Rock outcrops",
  meadow: "Grass & shrubs",
  snow: "Snow & ice",
  mist: "Valley mist",
};
export type Detail = keyof typeof details;
export type Layers = Record<Detail, boolean>;
export const defaults: Layers = {
  imagery: true,
  water: true,
  canopy: true,
  rocks: true,
  meadow: true,
  snow: true,
  mist: true,
};

// Infer likely surfaces from the source image and unexaggerated heights.
// Snow needs both bright pixels and altitude. A green lawn alone is not forest.
export function classify(
  r: number,
  g: number,
  b: number,
  meters: number,
  uniform: boolean,
) {
  const light = (r + 2 * g + b) * 0.25;
  if (
    meters > 1200 &&
    Math.min(r, g, b) > 166 &&
    Math.max(r, g, b) - Math.min(r, g, b) < 47
  )
    return "snow";
  if (
    meters === 0 ||
    (Math.min(b, g) - r > 9 && b - r > 0.46 * (g - r) && light < 190) ||
    (uniform && meters < 150 && light < 39 && g - r < 5 && b <= g + 12)
  )
    return "water";
  if (Math.min(g - r, g - b) >= 5 && light < 92) return "canopy";
  if (g > r && g > b + 14 && light >= 92) return "meadow";
  return "ground";
}

// RGBA packs distance inside water, tree cover, snow and local valley depth.
// Sample heights at the mesh resolution, retaining imagery for shoreline detail.
export function masks(data: Uint8ClampedArray, n: number, h: Float32Array) {
  const stride = divisions + 1;
  const valley = new Uint8Array(h.length);
  for (let j = 0; j < stride; j++)
    for (let i = 0; i < stride; i++) {
      const k = j * stride + i;
      const radius = 24;
      const sides =
        h[k - Math.min(i, radius)] +
        h[k + Math.min(divisions - i, radius)] +
        h[k - Math.min(j, radius) * stride] +
        h[k + Math.min(divisions - j, radius) * stride];
      valley[k] = 255 * T.MathUtils.smoothstep(sides / 4 - h[k], 8, 125);
    }
  const pixels = new Uint8Array(n * n * 4);
  const cover = new Uint8Array(n * n);
  let snow = false,
    mist = false,
    water = false,
    canopy = false;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const index = y * n + x,
        i = index * 4;
      const k =
        Math.round(((y + 0.5) * divisions) / n) * stride +
        Math.round(((x + 0.5) * divisions) / n);
      const g = data[i + 1];
      const uniform =
        Math.abs(data[i + (x < n - 4 ? 16 : -16) + 1] - g) < 9 &&
        Math.abs(data[i + (y < n - 4 ? 16 : -16) * n + 1] - g) < 9;
      const type = classify(data[i], g, data[i + 2], h[k], uniform);
      if (type === "water") {
        water = true;
        pixels[i] = 255;
        cover[index] = 2;
      }
      if (type === "canopy") {
        canopy = true;
        pixels[i + 1] = 255;
        cover[index] = 1;
      }
      if (type === "snow") {
        snow = true;
        pixels[i + 2] = 255;
      }
      if (type === "meadow") cover[index] = 3;
      pixels[i + 3] = valley[k];
      if (valley[k] > 12) mist = true;
    }
  // Two passes approximate distance to shore. This controls tint, not bathymetry.
  for (const direction of [1, -1]) {
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = 4 * (direction === 1 ? j * n + i : n * n - 1 - (j * n + i));
        if (!pixels[k]) continue;
        if (i) pixels[k] = Math.min(pixels[k], pixels[k - 4 * direction] + 10);
        if (j) {
          const prev = k - 4 * n * direction;
          pixels[k] = Math.min(pixels[k], pixels[prev] + 10);
          if (i)
            pixels[k] = Math.min(pixels[k], pixels[prev - 4 * direction] + 14);
          if (i < n - 1)
            pixels[k] = Math.min(pixels[k], pixels[prev + 4 * direction] + 14);
        }
      }
  }
  return { cover, pixels, available: { water, canopy, mist, snow } };
}

export function landscapeMaterial(
  texture: T.Texture,
  pixels: Uint8Array,
  n: number,
  width: number,
) {
  const mask = new T.DataTexture(pixels, n, n);
  mask.flipY = true;
  mask.generateMipmaps = true;
  mask.minFilter = T.LinearMipmapLinearFilter;
  mask.magFilter = T.LinearFilter;
  mask.needsUpdate = true;
  const material = new T.MeshStandardMaterial({
    map: texture,
    roughness: 0.94,
  });
  const enabled = new T.Vector4();
  const range = { value: 4 };
  const imagery = { value: 1 };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      landMask: { value: mask },
      layers: { value: enabled },
      focusRange: range,
      imagery,
      regional: { value: width > 10000 ? 1 : 0 },
    });
    shader.fragmentShader =
      `
    uniform sampler2D landMask;
    uniform vec4 layers;
    uniform float focusRange;
    uniform float imagery;
    uniform float regional;

    float grain(vec2 p) {
      vec2 i=floor(p), t=fract(p);
      t=t*t*(3.0-2.0*t);
      vec4 s=vec4(0.,12.9898,78.233,91.2228)+dot(i,vec2(12.9898,78.233));
      vec4 v=fract(sin(s)*43758.5453);
      return mix(mix(v.x,v.y,t.x),mix(v.z,v.w,t.x),t.y);
    }
   ` +
      shader.fragmentShader
        .replace(
          "#include <normal_fragment_maps>",
          `
    #include <normal_fragment_maps>
    vec4 terrain=texture2D(landMask,vMapUv);
    // Blend reflections in over several image pixels. The source shoreline
    // stays visible even where shallow water grades from blue into green.
    float depth=mix(terrain.r,texture2D(landMask,vMapUv,1.8).r,.55);
    float water=layers.x*smoothstep(.015,mix(.58,.28,regional),depth);
    float snow=layers.z*terrain.b;
    float forest=layers.y*smoothstep(.26,.76,texture2D(landMask,vMapUv,2.).g);
    vec2 uv=vMapUv;
    // Clustered crowns on the regional models, fine texture on local ones.
    float leaf=grain(uv*145.)*.65+grain(uv*382.)*.35;
    float crowns=forest*mix(.45,1.,regional);
    // A matte base makes the generated layers inspectable in isolation.
    vec3 reliefBase=mix(vec3(.46,.45,.42),vec3(.045,.145,.085),forest*.92);
    diffuseColor.rgb=mix(reliefBase,diffuseColor.rgb,imagery);
    diffuseColor.rgb*=1.+crowns*(leaf-.45)*.75;
    float relief=leaf*crowns*.003 + snow*grain(uv*260.)*.00055;
    vec3 bump=dFdx(relief)*normalize(dFdx(-vViewPosition))+
              dFdy(relief)*normalize(dFdy(-vViewPosition));
    normal=normalize(normal-bump/max(.002,length(fwidth(vViewPosition))));
    diffuseColor.rgb=mix(diffuseColor.rgb, vec3(.82,.90,.99),snow*mix(.94,.56,imagery));
    roughnessFactor=mix(roughnessFactor,.48,snow);

    // Small ripples catch the light as the camera moves. Use level normals
    // for water even when the elevation grid rounds off a steep lakeshore.
    float rippleScale=1.-.78*regional;
    float wave=grain(uv*vec2(64.,390.) + 3.*grain(uv*18.))-.5;
    float swell=grain(uv*vec2(132.,57.))-.5;
    vec3 lakeNormal=normalize(mat3(viewMatrix)*vec3(.095*swell*rippleScale,.16*wave*rippleScale,1.));
    normal=normalize(mix(normal,lakeNormal,water));
    roughnessFactor=mix(roughnessFactor,.25,water);
    float shore=1.-smoothstep(.0,.90-.50*regional,depth);
    vec3 lake=mix(vec3(.005,.091,.106),vec3(.032,.21,.21),shore);
    diffuseColor.rgb=mix(diffuseColor.rgb,lake,water*mix(1.,.32,imagery));
   `,
        )
        .replace(
          "#include <opaque_fragment>",
          `
    float grazing=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
    float glint=pow(max(0.,wave+.5),6.);
    vec3 skyTint=vec3(.54,.73,.84);
    outgoingLight=mix(outgoingLight,skyTint,water*(.014+.22*pow(grazing,3.)+.05*glint*rippleScale));
    // A cool falloff settles into valleys, strongest on the far slope.
    float distanceFade=smoothstep(-.65,1.18,length(vViewPosition)-focusRange);
    float mist=layers.w*terrain.a*distanceFade*(1.-water)*(.08+.085*grain(uv*8.));
    outgoingLight=mix(outgoingLight,vec3(.65,.76,.84),mist);
    #include <opaque_fragment>
   `,
        );
  };
  return {
    material,
    range,
    setLayers(options: Layers) {
      imagery.value = Number(options.imagery);
      enabled.set(
        +options.water,
        +options.canopy,
        +options.snow,
        +options.mist,
      );
    },
    dispose() {
      mask.dispose();
      material.dispose();
    },
  };
}
