import * as THREE from "three";

/**
 * A tiny tile of cotton jersey, drawn once: rows of V-shaped stitches turned into a normal map.
 * Laid over the model's own seam normals (see `withKnit`), it makes the cloth read as knitted
 * fabric when the 3D view zooms in, and the prints look printed into it.
 */
export function knitNormalMap(size = 256, wales = 16, courses = 12): THREE.DataTexture {
  const cw = size / wales;
  const ch = size / courses;
  const height = new Float32Array(size * size);

  // A stitch leg: a slanted capsule from the top of its row into the row below (loops interlock).
  const leg = (px: number, py: number, x0: number, y0: number, x1: number, y1: number, r: number) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy)));
    const ex = px - (x0 + t * dx);
    const ey = py - (y0 + t * dy);
    const d = Math.sqrt(ex * ex + ey * ey) / r;
    return d >= 1 ? 0 : Math.cos((d * Math.PI) / 2) * (0.75 + 0.25 * Math.sin(t * Math.PI));
  };

  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let h = 0;
      const col = Math.floor(x / cw);
      const row = Math.floor(y / ch);
      // This stitch and its neighbours above and to the sides (legs reach a little past their cell).
      for (let dc = -1; dc <= 1; dc++)
        for (let dr = -1; dr <= 0; dr++) {
          const cx = (col + dc + 0.5) * cw;
          const top = (row + dr) * ch;
          let px = x;
          // Wrap so the tile repeats without a seam.
          if (cx - px > size / 2) px += size;
          if (px - cx > size / 2) px -= size;
          const r = cw * 0.3;
          h = Math.max(h, leg(px, y, cx - cw * 0.34, top, cx - cw * 0.04, top + ch * 1.15, r), leg(px, y, cx + cw * 0.34, top, cx + cw * 0.04, top + ch * 1.15, r));
        }
      height[y * size + x] = h;
    }

  // A little fibre noise, so the cloth isn't too perfect.
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < height.length; i++) height[i] += (random() - 0.5) * 0.08;

  const data = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];
  const strength = 3.5;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const nx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const ny = (at(x, y - 1) - at(x, y + 1)) * strength;
      const l = Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      data[i] = ((nx / l) * 0.5 + 0.5) * 255;
      data[i + 1] = ((ny / l) * 0.5 + 0.5) * 255;
      data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      // Alpha: how high the yarn is, for a touch of shade between the stitches.
      data[i + 3] = Math.min(1, Math.max(0, height[y * size + x])) * 255;
    }

  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** How high the garment is knitted (its own height, y up): above it there is no cloth yet. */
export type KnitLevel = { value: number };
/** Well above any garment: finished. */
export const KNITTED = 100;

/**
 * Adds the knit on top of a material's own normal map (tangent space, "whiteout" blend) and a
 * soft shade between the stitches. `repeat` is how many tiles fit across the texture atlas.
 * The material needs a normal map of its own (the garment models carry their seam normals).
 * Cloth above `level` isn't drawn, and the last rows below it are loose loops ("Knit it").
 */
export function withKnit<M extends THREE.MeshStandardMaterial>(material: M, knit: THREE.Texture, repeat: number, level: KnitLevel, strength = 0.4): M {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.knitMap = { value: knit };
    shader.uniforms.knitRepeat = { value: repeat };
    shader.uniforms.knitStrength = { value: strength };
    shader.uniforms.knitLevel = level;
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "varying float vKnitY;\nvoid main() {")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n  vKnitY = position.y;");
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "uniform sampler2D knitMap;\nuniform float knitRepeat;\nuniform float knitStrength;\nuniform float knitLevel;\nvarying float vKnitY;\nvoid main() {")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
#ifdef USE_NORMALMAP
  if (vKnitY > knitLevel) discard;
  float knitLoose = clamp(1.0 - (knitLevel - vKnitY) / 0.4, 0.0, 1.0);
  if (texture2D(knitMap, vNormalMapUv * knitRepeat * 0.3).a < knitLoose * 0.7) discard;
  diffuseColor.rgb *= mix(1.0, 0.9 + 0.1 * texture2D(knitMap, vNormalMapUv * knitRepeat).a, knitStrength);
#endif`,
      )
      // The normal-map chunk is still an #include here: swap in its text with the knit added.
      .replace(
        "#include <normal_fragment_maps>",
        THREE.ShaderChunk.normal_fragment_maps.replace(
          "mapN.xy *= normalScale;",
          `mapN.xy *= normalScale;
  vec3 knitN = texture2D(knitMap, vNormalMapUv * knitRepeat).xyz * 2.0 - 1.0;
  mapN = normalize(vec3(mapN.xy + knitN.xy * knitStrength, mapN.z * knitN.z));`,
        ),
      );
  };
  material.customProgramCacheKey = () => `knit-${repeat}-${strength}`;
  return material;
}
