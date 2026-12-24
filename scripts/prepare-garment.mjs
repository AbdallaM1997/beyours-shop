// Turns a downloaded cloth-simulation garment (Marvelous Designer / CLO export, glTF binary) into
// the model and flat pattern the Studio uses, for garments printed by projection (hoodie,
// sweatshirt). The tee keeps its own sewing-pattern pipeline (scripts/tee-pattern.mjs).
//
//   node scripts/prepare-garment.mjs hoodie ~/Downloads/hoodie.glb
//
// What it does:
//  - keeps only the outer surface of the cloth (these exports are "thick": every piece has an outer
//    and an inner surface and edge strips); the inside is drawn from the back of the outer surface
//  - drops drawstrings (thin tubes; kids' hoodies are better without them)
//  - sorts each piece: front body, back body, each sleeve (split into its front and back half), or
//    plain trim (hood, hem band, cuffs, edge bands) that takes the garment colour but no print
//  - gives every printed surface new texture coordinates: the garment seen flat from the front
//    (left half of the texture) and from the back (right half, mirrored, as you'd see it from
//    behind), so a design drawn on the flat front lands on the same spot in 3D and in print
//  - keeps the original coordinates as a second set for the model's own seam / knit normal map
//  - bakes soft shade in the folds into vertex colours
//  - writes public/models/<name>.glb (smaller: no colour textures, no spare coordinate sets) and
//    src/lib/garments/<name>-data.ts: each view's printable outlines and the overlays drawn on the flat view
//
// Credits stay with the model: keep the author and licence from the source file's `asset.extras`.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";

const [name, source] = process.argv.slice(2);
if (!name || !source) throw new Error("usage: node scripts/prepare-garment.mjs <name> <model.glb>");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Per garment: metres per model unit, how big it shows in the 3D scene (scene units per metre),
 * which height of the model lands where, and the heights that sort the plain trims (metres):
 * hem band below `hemY`, cuffs below `cuffY`, the hood above `hoodMinY`, a neck rib above `collarMinY`.
 * `thin`: the cloth is one surface (no inside layer to drop), so every piece is kept.
 * `stringMaxW`: pieces narrower than this (metres) down the front middle are drawstrings, dropped.
 */
const SETTINGS = {
  // Cavity Studios "Hoodie": modelled in millimetres, arms out, hood lying down the back; shoulders
  // at 1.62 m, hem band below 1.19 m. Drawstrings are 3.3 cm wide tubes.
  hoodie: { unit: 0.001, scale: 4.6, shoulderY: 1.62, sceneShoulderY: 0.85, hemY: 1.19, cuffY: 1.19, hoodMinY: 1.5, collarMinY: Infinity, stringMaxW: 0.04 },
  // Modelled in decimetres, arms out; shoulders at 1.55 m, neck rib from 1.60 m. A little smaller, so the arms fit the 3D view.
  sweatshirt: { thin: true, unit: 0.1, scale: 4.4, shoulderY: 1.55, sceneShoulderY: 0.95, hemY: 0.98, cuffY: 1.11, hoodMinY: Infinity, collarMinY: 1.59 },
};
const S = SETTINGS[name];
if (!S) throw new Error(`no settings for ${name}`);

// ——— Read the GLB ———
const glb = readFileSync(source);
const jsonLength = glb.readUInt32LE(12);
const gltf = JSON.parse(glb.subarray(20, 20 + jsonLength).toString());
const bin = glb.subarray(20 + jsonLength + 8);
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
function accessor(index) {
  const a = gltf.accessors[index];
  const view = gltf.bufferViews[a.bufferView];
  const n = SIZES[a.type];
  const bytes = { 5126: 4, 5125: 4, 5123: 2, 5121: 1 }[a.componentType];
  const stride = view.byteStride || n * bytes;
  const dv = new DataView(bin.buffer, bin.byteOffset + (view.byteOffset || 0) + (a.byteOffset || 0));
  const out = new Float64Array(a.count * n);
  for (let i = 0; i < a.count; i++)
    for (let c = 0; c < n; c++) {
      const at = i * stride + c * bytes;
      out[i * n + c] = a.componentType === 5126 ? dv.getFloat32(at, true) : a.componentType === 5125 ? dv.getUint32(at, true) : a.componentType === 5123 ? dv.getUint16(at, true) : dv.getUint8(at);
    }
  return out;
}
const credit = gltf.asset?.extras ?? {};

// The normal map: the model's seams and knit, in its own texture coordinates.
const material0 = gltf.materials[gltf.meshes[0].primitives[0].material];
const normalImage = gltf.images[gltf.textures[material0.normalTexture.index].source];
const normalView = gltf.bufferViews[normalImage.bufferView];
const normalPng = Buffer.from(bin.subarray(normalView.byteOffset || 0, (normalView.byteOffset || 0) + normalView.byteLength));
const normalUvSet = material0.normalTexture.texCoord ?? 0;

// ——— Every piece (connected surface) of every mesh ———
// The scene nodes of these exports turn the model and turn it back, so positions are used as they are.
const islands = [];
for (const mesh of gltf.meshes)
  for (const p of mesh.primitives) {
    const pos = accessor(p.attributes.POSITION).map((v) => v * S.unit);
    const nor = accessor(p.attributes.NORMAL);
    const uv = accessor(p.attributes[`TEXCOORD_${normalUvSet}`]);
    const idx = accessor(p.indices);
    const count = pos.length / 3;
    const parent = Int32Array.from({ length: count }, (_, i) => i);
    const find = (x) => {
      while (parent[x] !== x) x = parent[x] = parent[parent[x]];
      return x;
    };
    for (let t = 0; t < idx.length; t += 3) for (let e = 1; e < 3; e++) parent[find(idx[t + e])] = find(idx[t]);
    const groups = new Map();
    for (let t = 0; t < idx.length; t += 3) {
      const r = find(idx[t]);
      (groups.get(r) ?? groups.set(r, []).get(r)).push(idx[t], idx[t + 1], idx[t + 2]);
    }
    for (const tris of groups.values()) islands.push({ pos, nor, uv, tris });
  }

function stats(isl) {
  const vs = [...new Set(isl.tris)];
  const box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity };
  let cx = 0, cy = 0, cz = 0;
  for (const v of vs) {
    const [x, y, z] = [isl.pos[v * 3], isl.pos[v * 3 + 1], isl.pos[v * 3 + 2]];
    cx += x; cy += y; cz += z;
    box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x);
    box.y0 = Math.min(box.y0, y); box.y1 = Math.max(box.y1, y);
    box.z0 = Math.min(box.z0, z); box.z1 = Math.max(box.z1, z);
  }
  return { ...box, cx: cx / vs.length, cy: cy / vs.length, cz: cz / vs.length, vs };
}
for (const isl of islands) isl.s = stats(isl);

// ——— Sort the pieces ———
const all = islands.map((i) => i.s);
const minY = Math.min(...all.map((s) => s.y0));
const maxY = Math.max(...all.map((s) => s.y1));
const bodyHalf = 0.15;
for (const isl of islands) {
  const s = isl.s;
  const w = s.x1 - s.x0;
  const h = s.y1 - s.y0;
  if (w < (S.stringMaxW ?? 0.03) && Math.abs(s.cx) < 0.07 && h > 0.08) isl.kind = "string";
  else if (s.y0 > S.hoodMinY) isl.kind = "hood";
  else if (s.y0 > S.collarMinY && Math.abs(s.cx) < 0.1) isl.kind = "collar";
  else if (s.y1 < S.hemY && Math.abs(s.cx) < 0.2) isl.kind = "hem";
  else if (s.y1 < S.cuffY) isl.kind = "cuff";
  else if (Math.abs(s.cx) > bodyHalf && w > 0.06) isl.kind = s.cx > 0 ? "leftSleeve" : "rightSleeve";
  else isl.kind = s.cz > -0.07 ? "front" : "back";
}

// The middle of the body (and of each sleeve) at each height: outer surfaces face away from it.
const BIN = 0.02;
function axis(filter) {
  const bins = new Map();
  for (const isl of islands.filter(filter))
    for (const v of isl.s.vs) {
      const k = Math.round(isl.pos[v * 3 + 1] / BIN);
      const b = bins.get(k) ?? bins.set(k, [0, 0, 0]).get(k);
      b[0] += isl.pos[v * 3]; b[1] += isl.pos[v * 3 + 2]; b[2]++;
    }
  return (y) => {
    let k = Math.round(y / BIN);
    for (let d = 0; d < 200 && !bins.has(k); d++) k += k * BIN > (minY + maxY) / 2 ? -1 : 1;
    const b = bins.get(k) ?? [0, 0, 1];
    return [b[0] / b[2], b[1] / b[2]];
  };
}
const axes = {
  body: axis((i) => ["front", "back", "hem", "hood", "collar"].includes(i.kind)),
  leftSleeve: axis((i) => i.kind === "leftSleeve" || (i.kind === "cuff" && i.s.cx > 0)),
  rightSleeve: axis((i) => i.kind === "rightSleeve" || (i.kind === "cuff" && i.s.cx < 0)),
};
const axisOf = (isl) => (isl.kind === "leftSleeve" || (isl.kind === "cuff" && isl.s.cx > 0) ? axes.leftSleeve : isl.kind === "rightSleeve" || isl.kind === "cuff" ? axes.rightSleeve : axes.body);

// The hood is folded down in layers (outer, lining): which way is out isn't clear, and it is plain
// colour, so every layer of it stays.
for (const isl of islands) if (isl.kind === "hood") isl.outward = 1;
for (const isl of islands) {
  if (isl.kind === "string" || isl.kind === "hood") continue;
  const ax = axisOf(isl);
  let out = 0;
  for (const v of isl.s.vs) {
    const [x, y, z] = [isl.pos[v * 3], isl.pos[v * 3 + 1], isl.pos[v * 3 + 2]];
    const [ax0, az0] = ax(y);
    const d = (x - ax0) * isl.nor[v * 3] + (z - az0) * isl.nor[v * 3 + 2];
    out += Math.sign(d);
  }
  isl.outward = out / isl.s.vs.length;
}
const kept = islands.filter((i) => i.kind !== "string" && (S.thin || i.outward > 0.5));
const count = (k) => kept.filter((i) => i.kind === k).reduce((n, i) => n + i.tris.length / 3, 0);
console.log("pieces kept:", ["front", "back", "leftSleeve", "rightSleeve", "hood", "collar", "hem", "cuff"].map((k) => `${k} ${count(k)}`).join(", "));

// ——— Scene coordinates (the tee's units) ———
const toScene = (x, y, z) => [x * S.scale, (y - S.shoulderY) * S.scale + S.sceneShoulderY, z * S.scale];

// Which view a printed triangle belongs to: body pieces by their side, sleeves by which half of the arm.
function viewOf(isl, tri) {
  if (isl.kind === "front" || isl.kind === "back") return isl.kind;
  let y = 0, z = 0;
  for (const v of tri) { y += isl.pos[v * 3 + 1] / 3; z += isl.pos[v * 3 + 2] / 3; }
  return z >= axisOf(isl)(y)[1] ? "front" : "back";
}

// ——— New texture coordinates: front view on the left half, back view (mirrored) on the right half ———
const sceneBox = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
for (const isl of kept)
  for (const v of isl.s.vs) {
    const [X, Y] = toScene(isl.pos[v * 3], isl.pos[v * 3 + 1], isl.pos[v * 3 + 2]);
    sceneBox.x0 = Math.min(sceneBox.x0, X, -X); sceneBox.x1 = Math.max(sceneBox.x1, X, -X);
    sceneBox.y0 = Math.min(sceneBox.y0, Y); sceneBox.y1 = Math.max(sceneBox.y1, Y);
  }
const W = sceneBox.x1 - sceneBox.x0;
const H = sceneBox.y1 - sceneBox.y0;
/** Scene units per texture unit, the same both ways (true proportions). */
const SPAN = Math.max(W / 0.48, H / 0.96);
const ATLAS = {
  front: { u0: 0.01 - sceneBox.x0 / SPAN, v0: 0.02 - sceneBox.y0 / SPAN, mirror: 1 },
  back: { u0: 0.51 - sceneBox.x0 / SPAN, v0: 0.02 - sceneBox.y0 / SPAN, mirror: -1 },
};
const atlasUv = (view, X, Y) => [ATLAS[view].u0 + (ATLAS[view].mirror * X) / SPAN, ATLAS[view].v0 + Y / SPAN];
/** A spot of plain garment colour: the top corner of the front half, off the garment. */
const PLAIN_UV = [0.005, 0.995];

// ——— Build the output mesh: printed pieces with their view, trim plain ———
const PRINTED = new Set(["front", "back", "leftSleeve", "rightSleeve"]);

// In one-surface models the body and sleeves run on under the bands (neck rib, hem, cuffs): what is
// right under a band is plain too, or the print would show through at its edges.
const underBand = (() => {
  if (!S.thin) return () => false;
  const trimPos = [];
  for (const isl of kept)
    if (!PRINTED.has(isl.kind)) for (const v of isl.tris) trimPos.push(isl.pos[v * 3], isl.pos[v * 3 + 1], isl.pos[v * 3 + 2]);
  if (!trimPos.length) return () => false;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(trimPos), 3));
  const trimBvh = new MeshBVH(g);
  const p = new THREE.Vector3(), hit = {};
  // Within 1.2 cm of a band (model metres).
  return (isl, tri) => {
    p.set(0, 0, 0);
    for (const v of tri) p.add(new THREE.Vector3(isl.pos[v * 3], isl.pos[v * 3 + 1], isl.pos[v * 3 + 2]).multiplyScalar(1 / 3));
    return !!trimBvh.closestPointToPoint(p, hit, 0, 0.012);
  };
})();
const outPos = [], outNor = [], outUv0 = [], outUv1 = [], outIdx = [];
const regionTris = { front: [], back: [] }; // for the flat outlines: [X, Y] triples per part
const partTris = {};
const bandCloth = [];
for (const isl of kept) {
  const map = new Map();
  const vert = (v, key, uv0) => {
    const k = `${v}|${key}`;
    if (map.has(k)) return map.get(k);
    const [X, Y, Z] = toScene(isl.pos[v * 3], isl.pos[v * 3 + 1], isl.pos[v * 3 + 2]);
    outPos.push(X, Y, Z);
    outNor.push(isl.nor[v * 3], isl.nor[v * 3 + 1], isl.nor[v * 3 + 2]);
    outUv0.push(...uv0(X, Y));
    // Keep the source's coordinates for its normal map, moved into 0..1 (the map repeats).
    outUv1.push(isl.uv[v * 2], isl.uv[v * 2 + 1] - Math.floor(isl.uv[v * 2 + 1]));
    const id = outPos.length / 3 - 1;
    map.set(k, id);
    return id;
  };
  for (let t = 0; t < isl.tris.length; t += 3) {
    const tri = [isl.tris[t], isl.tris[t + 1], isl.tris[t + 2]];
    if (!PRINTED.has(isl.kind) || underBand(isl, tri)) {
      outIdx.push(...tri.map((v) => vert(v, "plain", () => PLAIN_UV)));
      // Cloth under a band is drawn as part of the band on the flat view.
      if (PRINTED.has(isl.kind)) bandCloth.push([isl, tri]);
      continue;
    }
    const view = viewOf(isl, tri);
    const part = isl.kind === "front" || isl.kind === "back" ? isl.kind : view === "front" ? isl.kind : `${isl.kind}Back`;
    outIdx.push(...tri.map((v) => vert(v, view, (X, Y) => atlasUv(view, X, Y))));
    const pts = tri.map((v) => {
      const [X, Y] = toScene(isl.pos[v * 3], isl.pos[v * 3 + 1], isl.pos[v * 3 + 2]);
      return [ATLAS[view].mirror * X, Y];
    });
    (partTris[part] ??= []).push(pts);
    regionTris[view].push(pts);
  }
}
// Trim silhouettes for the flat drawing: the hood over the back, hem bands and cuffs at the ends.
const trimTris = { front: { hood: [], band: [] }, back: { hood: [], band: [] } };
for (const isl of kept) {
  if (PRINTED.has(isl.kind)) continue;
  for (let t = 0; t < isl.tris.length; t += 3) {
    const tri = [isl.tris[t], isl.tris[t + 1], isl.tris[t + 2]];
    const ax = axisOf(isl);
    let y = 0, z = 0;
    for (const v of tri) { y += isl.pos[v * 3 + 1] / 3; z += isl.pos[v * 3 + 2] / 3; }
    const view = isl.kind === "hood" ? (z < ax(y)[1] ? "back" : "front") : z >= ax(y)[1] ? "front" : "back";
    const pts = tri.map((v) => {
      const [X, Y] = toScene(isl.pos[v * 3], isl.pos[v * 3 + 1], isl.pos[v * 3 + 2]);
      return [ATLAS[view].mirror * X, Y];
    });
    trimTris[view][isl.kind === "hood" ? "hood" : "band"].push(pts);
  }
}

for (const [isl, tri] of bandCloth) {
  const view = viewOf(isl, tri);
  trimTris[view].band.push(tri.map((v) => {
    const [X, Y] = toScene(isl.pos[v * 3], isl.pos[v * 3 + 1], isl.pos[v * 3 + 2]);
    return [ATLAS[view].mirror * X, Y];
  }));
}

// ——— Flat outlines: rasterise each part's triangles, trace the edge, simplify ———
const CELL = 0.01; // scene units (about 1.8 mm on the model)
/**
 * The outer edge of the largest region the triangles cover (`all`: every region, largest first;
 * `crumbs`: also leave out regions under 4 % of the largest, bits of lining showing through).
 */
function outline(tris, all = false, crumbs = false) {
  if (!tris.length) return [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const t of tris) for (const [x, y] of t) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  x0 -= 2 * CELL; y0 -= 2 * CELL;
  const w = Math.ceil((x1 - x0) / CELL) + 3, h = Math.ceil((y1 - y0) / CELL) + 3;
  const grid = new Uint8Array(w * h);
  for (const t of tris) {
    const px = t.map(([x, y]) => [(x - x0) / CELL, (y - y0) / CELL]);
    const bx0 = Math.floor(Math.min(...px.map((p) => p[0]))), bx1 = Math.ceil(Math.max(...px.map((p) => p[0])));
    const by0 = Math.floor(Math.min(...px.map((p) => p[1]))), by1 = Math.ceil(Math.max(...px.map((p) => p[1])));
    const [a, b, c] = px;
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    for (let gy = by0; gy <= by1; gy++)
      for (let gx = bx0; gx <= bx1; gx++) {
        const p = [gx + 0.5, gy + 0.5];
        const w0 = ((b[0] - p[0]) * (c[1] - p[1]) - (b[1] - p[1]) * (c[0] - p[0])) / area;
        const w1 = ((c[0] - p[0]) * (a[1] - p[1]) - (c[1] - p[1]) * (a[0] - p[0])) / area;
        const eps = 0.35;
        if (w0 >= -eps && w1 >= -eps && 1 - w0 - w1 >= -eps) grid[gy * w + gx] = 1;
      }
  }
  // Close pinholes (a cell or two between triangles), then keep the largest region.
  const g2 = grid.slice();
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (!grid[y * w + x] && grid[y * w + x - 1] + grid[y * w + x + 1] + grid[(y - 1) * w + x] + grid[(y + 1) * w + x] >= 3) g2[y * w + x] = 1;
  const at = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? g2[y * w + x] : 0);
  // Edges between filled and empty cells, each running with the filled cell on its left; follow
  // them into loops. Where two regions touch at a corner, turn left, so each stays its own loop.
  const edges = new Map();
  const add = (a, b) => (edges.get(`${a}`) ?? edges.set(`${a}`, []).get(`${a}`)).push(b);
  for (let y = -1; y < h; y++)
    for (let x = -1; x < w; x++) {
      const here = at(x, y);
      if (here !== at(x + 1, y)) {
        const a = [x + 1, y], b = [x + 1, y + 1];
        if (here) add(a, b);
        else add(b, a);
      }
      if (here !== at(x, y + 1)) {
        const a = [x, y + 1], b = [x + 1, y + 1];
        if (here) add(b, a);
        else add(a, b);
      }
    }
  const loops = [];
  for (const [startKey, outs] of edges) {
    while (outs.length) {
      const loop = [];
      let from = startKey.split(",").map(Number);
      let to = outs.pop();
      loop.push(from);
      for (let guard = 0; guard < 1e6; guard++) {
        const key = `${to}`;
        if (key === startKey && loop.length > 2) break;
        loop.push(to);
        const next = edges.get(key);
        if (!next?.length) break;
        const din = [to[0] - from[0], to[1] - from[1]];
        let pick = 0;
        if (next.length > 1) {
          const cross = (c) => din[0] * (c[1] - to[1]) - din[1] * (c[0] - to[0]);
          pick = next.findIndex((c) => cross(c) > 0);
          if (pick < 0) pick = 0;
        }
        from = to;
        to = next.splice(pick, 1)[0];
      }
      if (loop.length > 8) loops.push(loop);
    }
  }
  const area = (l) => Math.abs(l.reduce((s, p, i) => { const q = l[(i + 1) % l.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  // Outer edges run one way round, holes the other: keep outer edges only.
  const signed = (l) => l.reduce((s, p, i) => { const q = l[(i + 1) % l.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
  const sorted = loops.sort((a, b) => area(b) - area(a));
  const outerSign = Math.sign(signed(sorted[0]));
  // Cell edges are stairs: thin them out, then round the corners (Chaikin, twice) so the flat
  // garment has smooth edges like the tee's pattern.
  const smooth = (pts) => {
    let out = pts;
    for (let k = 0; k < 2; k++)
      out = out.flatMap((p, i) => {
        const q = out[(i + 1) % out.length];
        return [
          [0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]],
          [0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]],
        ];
      });
    return simplifyLoop(out, CELL * 0.15);
  };
  const toPts = (l) => smooth(simplifyLoop(l.map(([x, y]) => [x * CELL + x0, y * CELL + y0]), CELL * 0.9));
  if (!all) return toPts(sorted[0]);
  // Every outer edge, largest first, but specks (and crumbs when asked).
  const big = area(sorted[0]);
  return sorted.filter((l) => Math.sign(signed(l)) === outerSign && area(l) > Math.max(40, crumbs ? big * 0.04 : 0)).map(toPts);
}
function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const [a, z] = [pts[0], pts[pts.length - 1]];
  let worst = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((z[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (z[1] - a[1])) / (Math.hypot(z[0] - a[0], z[1] - a[1]) || 1);
    if (d > worst) [worst, at] = [d, i];
  }
  return worst > eps ? [...simplify(pts.slice(0, at + 1), eps).slice(0, -1), ...simplify(pts.slice(at), eps)] : [a, z];
}
function simplifyLoop(pts, eps) {
  const half = pts.length >> 1;
  return [...simplify(pts.slice(0, half + 1), eps).slice(0, -1), ...simplify([...pts.slice(half), pts[0]], eps).slice(0, -1)];
}
const round = (pts) => pts.map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)]);
const parts = {};
for (const [part, tris] of Object.entries(partTris)) parts[part] = round(outline(tris));
for (const p of ["front", "back", "leftSleeve", "rightSleeve", "leftSleeveBack", "rightSleeveBack"]) if (!parts[p]?.length) throw new Error(`no ${p} outline`);
const trims = {};
for (const view of ["front", "back"]) trims[view] = Object.fromEntries(Object.entries(trimTris[view]).filter(([, t]) => t.length).map(([k, t]) => [k, outline(t, true, k === "hood").map(round)]));

// ——— Shade in the folds ———
const geometry = new THREE.BufferGeometry();
geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(outPos), 3));
geometry.setIndex(outIdx);
const bvh = new MeshBVH(geometry);
const RAYS = 64, REACH = 0.5; // scene units (about 9 cm)
const dirs = [];
for (let i = 0; i < RAYS; i++) {
  const r = Math.sqrt((i + 0.5) / RAYS), t = i * Math.PI * (3 - Math.sqrt(5));
  dirs.push(new THREE.Vector3(r * Math.cos(t), r * Math.sin(t), Math.sqrt(1 - r * r)));
}
const vertices = outPos.length / 3;
const ao = new Float32Array(vertices);
const ray = new THREE.Ray(), q = new THREE.Quaternion(), zAxis = new THREE.Vector3(0, 0, 1), n = new THREE.Vector3(), d = new THREE.Vector3();
for (let v = 0; v < vertices; v++) {
  n.set(outNor[v * 3], outNor[v * 3 + 1], outNor[v * 3 + 2]).normalize();
  q.setFromUnitVectors(zAxis, n);
  ray.origin.set(outPos[v * 3], outPos[v * 3 + 1], outPos[v * 3 + 2]).addScaledVector(n, 0.01);
  let open = 0;
  for (const dir of dirs) {
    ray.direction.copy(d.copy(dir).applyQuaternion(q));
    const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, REACH);
    open += hit ? hit.distance / REACH : 1;
  }
  ao[v] = open / RAYS;
}
for (let pass = 0; pass < 2; pass++) {
  const sum = new Float32Array(vertices), k = new Uint16Array(vertices);
  for (let i = 0; i < outIdx.length; i += 3) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { sum[outIdx[i + a]] += ao[outIdx[i + b]]; k[outIdx[i + a]]++; }
  for (let v = 0; v < vertices; v++) if (k[v]) ao[v] = sum[v] / k[v];
}
const colors = new Uint8Array(vertices * 4);
for (let v = 0; v < vertices; v++) {
  const c = Math.round(Math.min(1, 0.42 + 0.58 * Math.pow(ao[v], 1.4)) * 255);
  colors.set([c, c, c, 255], v * 4);
}

// ——— Write the GLB: one mesh, split into primitives of under 65,536 vertices (16-bit indices) ———
const chunks = [];
let length = 0;
const views = [], accessors = [];
function addView(bytes, target) {
  while (length % 4) { chunks.push(Buffer.alloc(1)); length++; }
  views.push({ buffer: 0, byteOffset: length, byteLength: bytes.byteLength, ...(target ? { target } : {}) });
  chunks.push(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  length += bytes.byteLength;
  return views.length - 1;
}
function addAccessor(array, type, componentType, target, extra = {}) {
  const n = SIZES[type];
  const acc = { bufferView: addView(array, target), componentType, count: array.length / n, type, ...extra };
  if (type === "VEC3" && componentType === 5126) {
    acc.min = [0, 1, 2].map((c) => Math.min(...Array.from({ length: acc.count }, (_, i) => array[i * 3 + c])));
    acc.max = [0, 1, 2].map((c) => Math.max(...Array.from({ length: acc.count }, (_, i) => array[i * 3 + c])));
  }
  accessors.push(acc);
  return accessors.length - 1;
}
const primitives = [];
{
  // Greedy split by triangles, re-indexing vertices into each primitive.
  let local = new Map(), lp = [], ln = [], lu0 = [], lu1 = [], lc = [], li = [];
  const flush = () => {
    if (!li.length) return;
    primitives.push({
      attributes: {
        POSITION: addAccessor(new Float32Array(lp), "VEC3", 5126, 34962),
        NORMAL: addAccessor(new Float32Array(ln), "VEC3", 5126, 34962),
        TEXCOORD_0: addAccessor(new Float32Array(lu0), "VEC2", 5126, 34962),
        TEXCOORD_1: addAccessor(new Float32Array(lu1), "VEC2", 5126, 34962),
        COLOR_0: addAccessor(new Uint8Array(lc), "VEC4", 5121, 34962, { normalized: true }),
      },
      indices: addAccessor(new Uint16Array(li), "SCALAR", 5123, 34963),
      material: 0,
    });
    local = new Map(); lp = []; ln = []; lu0 = []; lu1 = []; lc = []; li = [];
  };
  for (let t = 0; t < outIdx.length; t += 3) {
    if (local.size > 65000) flush();
    for (let e = 0; e < 3; e++) {
      const v = outIdx[t + e];
      if (!local.has(v)) {
        local.set(v, local.size);
        lp.push(outPos[v * 3], outPos[v * 3 + 1], outPos[v * 3 + 2]);
        ln.push(outNor[v * 3], outNor[v * 3 + 1], outNor[v * 3 + 2]);
        lu0.push(outUv0[v * 2], outUv0[v * 2 + 1]);
        lu1.push(outUv1[v * 2], outUv1[v * 2 + 1]);
        lc.push(...colors.subarray(v * 4, v * 4 + 4));
      }
      li.push(local.get(v));
    }
  }
  flush();
}
const pngView = addView(normalPng);
const doc = {
  asset: { version: "2.0", generator: "beyours scripts/prepare-garment.mjs", extras: credit },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ name, mesh: 0 }],
  meshes: [{ name, primitives }],
  materials: [{ name: `${name}_cloth`, doubleSided: true, pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.95 }, normalTexture: { index: 0, texCoord: 1 } }],
  textures: [{ source: 0, sampler: 0 }],
  samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
  images: [{ bufferView: pngView, mimeType: "image/png" }],
  accessors,
  bufferViews: views,
  buffers: [{ byteLength: length }],
};
while (length % 4) { chunks.push(Buffer.alloc(1)); length++; }
doc.buffers[0].byteLength = length;
let json = Buffer.from(JSON.stringify(doc));
json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
const binChunk = Buffer.concat(chunks);
const header = Buffer.alloc(12);
header.write("glTF", 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + json.length + 8 + binChunk.length, 8);
const chunkHead = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.write(type, 4); return b; };
const target = join(root, "public/models", `${name}.glb`);
writeFileSync(target, Buffer.concat([header, chunkHead(json.length, "JSON"), json, chunkHead(binChunk.length, "BIN\0"), binChunk]));

// ——— The flat pattern for the Studio ———
mkdirSync(join(root, "src/lib/garments"), { recursive: true });
const data = {
  /** Scene units per texture unit. */
  span: +SPAN.toFixed(6),
  atlas: Object.fromEntries(Object.entries(ATLAS).map(([k, a]) => [k, { u0: +a.u0.toFixed(6), v0: +a.v0.toFixed(6), mirror: a.mirror }])),
  parts,
  trims,
  credit: { title: credit.title ?? name, author: (credit.author ?? "").replace(/\s*\(.*\)$/, ""), url: credit.source ?? "", license: "CC BY 4.0" },
};
writeFileSync(
  join(root, "src/lib/garments", `${name}-data.ts`),
  `// Generated by scripts/prepare-garment.mjs from the downloaded model. Do not edit by hand.
/**
 * The ${name} laid flat as seen from the front and from the back (scene units, x to the right as
 * you look at that side, y up). \`parts\` are the printable outlines; \`trims\` the plain pieces drawn
 * on the flat view (hood, hem band and cuffs). A point (x, y) of a view has texture coordinates
 * (u0 + x / span, v0 + y / span) from that view's \`atlas\` entry.
 */
export const ${name.toUpperCase()}_PATTERN = ${JSON.stringify(data)} as const;
`,
);
console.log(`wrote ${target} (${(Buffer.byteLength(readFileSync(target)) / 1e6).toFixed(2)} MB), ${vertices} vertices, ${outIdx.length / 3} triangles`);
console.log(Object.entries(parts).map(([k, p]) => `${k}: ${p.length} points`).join(", "));
