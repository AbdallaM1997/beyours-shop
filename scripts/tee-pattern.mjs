// Reads the 3D tee model (public/models/tshirt.glb) and writes its sewing-pattern pieces (front,
// back, both sleeves) to src/lib/tee-pattern-data.ts: each piece's outline in "cloth" units (the
// 3D tee's own units, true proportions) with the matching texture coordinates. The Studio's flat
// tee, its print files and the 3D texture are all built from these. Run with node after changing
// the model.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const glb = readFileSync(join(root, "public/models/tshirt.glb"));
const jsonLength = glb.readUInt32LE(12);
const gltf = JSON.parse(glb.subarray(20, 20 + jsonLength).toString());
const bin = 20 + jsonLength + 8;

/** Same placement as TEE_MODEL in src/lib/tee-3d.ts. */
const SCALE = 3.68 / 66;
const ORIGIN = [0, 100 + 1.9 / SCALE, -1.05];

function accessor(i) {
  const a = gltf.accessors[i];
  const view = gltf.bufferViews[a.bufferView];
  const offset = bin + (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const out = [];
  if (a.componentType === 5126) {
    const stride = view.byteStride ?? n * 4;
    for (let k = 0; k < a.count; k++) out.push(Array.from({ length: n }, (_, c) => glb.readFloatLE(offset + k * stride + c * 4)));
  } else {
    const size = a.componentType === 5125 ? 4 : 2;
    for (let k = 0; k < a.count; k++) out.push(size === 4 ? glb.readUInt32LE(offset + k * 4) : glb.readUInt16LE(offset + k * 2));
  }
  return out;
}

/** The cloth is two-sided with stitched edges: weld by texture coordinate and drop repeated or collapsed triangles. */
function meshPieces(mesh) {
  const p = mesh.primitives[0];
  const pos = accessor(p.attributes.POSITION).map((q) => q.map((x, k) => (x - ORIGIN[k]) * SCALE));
  const uv = accessor(p.attributes.TEXCOORD_0);
  const index = accessor(p.indices);
  const ids = new Map();
  const rep = [];
  const weld = (i) => {
    const key = `${uv[i][0].toFixed(5)},${uv[i][1].toFixed(5)}`;
    if (!ids.has(key)) ids.set(key, rep.push(i) - 1);
    return ids.get(key);
  };
  const seen = new Set();
  const edges = new Map();
  const tris = [];
  for (let t = 0; t < index.length; t += 3) {
    const v = [weld(index[t]), weld(index[t + 1]), weld(index[t + 2])];
    const key = [...v].sort((a, b) => a - b).join();
    if (seen.has(key) || v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue;
    seen.add(key);
    tris.push([index[t], index[t + 1], index[t + 2]]);
    for (let e = 0; e < 3; e++) {
      const [a, b] = [v[e], v[(e + 1) % 3]].sort((x, y) => x - y);
      edges.set(`${a}_${b}`, (edges.get(`${a}_${b}`) ?? 0) + 1);
    }
  }
  const next = new Map();
  for (const [key, count] of edges) {
    if (count !== 1) continue;
    const [a, b] = key.split("_").map(Number);
    for (const [x, y] of [[a, b], [b, a]]) (next.get(x) ?? next.set(x, []).get(x)).push(y);
  }
  const loops = [];
  const used = new Set();
  for (const start of next.keys()) {
    if (used.has(start)) continue;
    const loop = [start];
    used.add(start);
    let prev = -1;
    let cur = start;
    for (;;) {
      const n = next.get(cur).find((x) => x !== prev && !used.has(x));
      if (n === undefined) break;
      used.add(n);
      loop.push(n);
      prev = cur;
      cur = n;
    }
    if (loop.length >= 20) loops.push(loop.map((v) => ({ uv: uv[rep[v]], pos: pos[rep[v]] })));
  }
  return { loops, tris, pos, uv };
}

const inside = (u, v, pts) => {
  let c = false;
  for (let i = 0, k = pts.length - 1; i < pts.length; k = i++) {
    const a = pts[i].uv;
    const b = pts[k].uv;
    if (a[1] > v !== b[1] > v && u < ((b[0] - a[0]) * (v - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};

function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const [a, z] = [pts[0], pts[pts.length - 1]];
  let worst = 0;
  let at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((z[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (z[1] - a[1])) / Math.hypot(z[0] - a[0], z[1] - a[1]);
    if (d > worst) [worst, at] = [d, i];
  }
  return worst > eps ? [...simplify(pts.slice(0, at + 1), eps).slice(0, -1), ...simplify(pts.slice(at), eps)] : [a, z];
}

const pieces = {};
for (const mesh of gltf.meshes) {
  // The collar rib (FABRIC_2) and the neck label (FABRIC_4) don't take prints.
  const material = gltf.materials[mesh.primitives[0].material ?? -1]?.name ?? "";
  if (material.startsWith("FABRIC_2") || material.startsWith("FABRIC_4")) continue;
  const { loops, tris, pos, uv } = meshPieces(mesh);
  for (const loop of loops) {
    const mean = [0, 1, 2].map((k) => loop.reduce((s, p) => s + p.pos[k], 0) / loop.length);
    const name = Math.abs(mean[0]) > 0.8 ? (mean[0] > 0 ? "leftSleeve" : "rightSleeve") : mean[2] > 0 ? "front" : "back";
    // Cloth units per texture unit, across (u) and up (v): |3D edge|² ≈ A·du² + B·dv², least squares.
    const s = [0, 0, 0, 0, 0];
    for (const t of tris) {
      const cu = (uv[t[0]][0] + uv[t[1]][0] + uv[t[2]][0]) / 3;
      const cv = (uv[t[0]][1] + uv[t[1]][1] + uv[t[2]][1]) / 3;
      if (!inside(cu, cv, loop)) continue;
      for (let e = 0; e < 3; e++) {
        const [a, b] = [t[e], t[(e + 1) % 3]];
        const l2 = (pos[a][0] - pos[b][0]) ** 2 + (pos[a][1] - pos[b][1]) ** 2 + (pos[a][2] - pos[b][2]) ** 2;
        const du2 = (uv[a][0] - uv[b][0]) ** 2;
        const dv2 = (uv[a][1] - uv[b][1]) ** 2;
        s[0] += du2 * du2;
        s[1] += du2 * dv2;
        s[2] += dv2 * dv2;
        s[3] += l2 * du2;
        s[4] += l2 * dv2;
      }
    }
    const det = s[0] * s[2] - s[1] * s[1];
    const su = Math.sqrt((s[3] * s[2] - s[4] * s[1]) / det);
    const sv = Math.sqrt((s[0] * s[4] - s[1] * s[3]) / det);
    // Outline in texture units, simplified to about half a millimetre of cloth on a kids' tee.
    const flat = loop.map((p) => [p.uv[0] * su, p.uv[1] * sv]);
    const half = flat.length >> 1;
    const outline = [...simplify(flat.slice(0, half + 1), 0.006).slice(0, -1), ...simplify([...flat.slice(half), flat[0]], 0.006).slice(0, -1)];
    pieces[name] = { su: +su.toFixed(5), sv: +sv.toFixed(5), outline: outline.map(([x, y]) => [+(x / su).toFixed(5), +(y / sv).toFixed(5)]) };
  }
}

for (const name of ["front", "back", "leftSleeve", "rightSleeve"]) if (!pieces[name]) throw new Error(`No ${name} piece found`);

const out = `// Generated by scripts/tee-pattern.mjs from public/models/tshirt.glb. Do not edit by hand.
/**
 * The 3D tee's sewing-pattern pieces. \`outline\` is each piece's edge in texture coordinates
 * (u across, v up the garment); \`su\` and \`sv\` are cloth units per texture unit, so
 * (u·su, v·sv) is the piece laid flat in true proportions.
 */
export const TEE_PATTERN = ${JSON.stringify(pieces, null, 0).replace(/\],\[/g, "], [")} as const;
`;
writeFileSync(join(root, "src/lib/tee-pattern-data.ts"), out);
console.log(Object.entries(pieces).map(([k, p]) => `${k}: ${p.outline.length} points, ${p.su} × ${p.sv}`).join("\n"));
