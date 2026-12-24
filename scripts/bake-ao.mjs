// Bakes soft shadow in the folds (ambient occlusion) into a garment model, once, so the 3D view
// gets depth under the arms, in the folds and round the collar without any work in the browser.
//
//   node scripts/bake-ao.mjs public/models/tshirt.glb
//
// Writes <model>.ao.json next to the model: for each piece (by its material's name, which three.js keeps), one byte per vertex,
// 255 = open, lower = more hidden, base64. Run again after changing the model.
import { readFileSync, writeFileSync } from "node:fs";
import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";

const file = process.argv[2];
if (!file) throw new Error("usage: node scripts/bake-ao.mjs <model.glb>");

const RAYS = 96;
/** How far a fold can shade from, in model units (the models are in cm). */
const REACH = 9;

// ——— Read the GLB (positions, normals, indices of every mesh) ———
const glb = readFileSync(file);
const jsonLength = glb.readUInt32LE(12);
const gltf = JSON.parse(glb.subarray(20, 20 + jsonLength).toString());
const bin = glb.subarray(20 + jsonLength + 8);

const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
function accessor(index) {
  const a = gltf.accessors[index];
  const view = gltf.bufferViews[a.bufferView];
  const n = SIZES[a.type];
  const Type = a.componentType === 5126 ? Float32Array : a.componentType === 5125 ? Uint32Array : a.componentType === 5123 ? Uint16Array : Uint8Array;
  const stride = view.byteStride || n * Type.BYTES_PER_ELEMENT;
  const out = new (Type === Float32Array ? Float32Array : Uint32Array)(a.count * n);
  const dv = new DataView(bin.buffer, bin.byteOffset + (view.byteOffset || 0) + (a.byteOffset || 0));
  for (let i = 0; i < a.count; i++)
    for (let c = 0; c < n; c++) {
      const at = i * stride + c * Type.BYTES_PER_ELEMENT;
      out[i * n + c] = Type === Float32Array ? dv.getFloat32(at, true) : Type === Uint32Array ? dv.getUint32(at, true) : Type === Uint16Array ? dv.getUint16(at, true) : dv.getUint8(at);
    }
  return out;
}

const meshes = gltf.meshes.flatMap((m) =>
  m.primitives.map((p) => ({ name: gltf.materials[p.material].name, position: accessor(p.attributes.POSITION), normal: accessor(p.attributes.NORMAL), index: accessor(p.indices) })),
);

// ——— One BVH over every piece, so the sleeves shade the body and the other way round ———
const all = new THREE.BufferGeometry();
const count = meshes.reduce((n, m) => n + m.position.length / 3, 0);
const positions = new Float32Array(count * 3);
const indices = [];
let base = 0;
for (const m of meshes) {
  positions.set(m.position, base * 3);
  for (const i of m.index) indices.push(i + base);
  base += m.position.length / 3;
}
all.setAttribute("position", new THREE.BufferAttribute(positions, 3));
all.setIndex(indices);
const bvh = new MeshBVH(all);

// Evenly spread directions on the half sphere round +z (cosine weighted), turned to each normal.
const dirs = [];
const golden = Math.PI * (3 - Math.sqrt(5));
for (let i = 0; i < RAYS; i++) {
  const r = Math.sqrt((i + 0.5) / RAYS);
  const t = i * golden;
  dirs.push(new THREE.Vector3(r * Math.cos(t), r * Math.sin(t), Math.sqrt(1 - r * r)));
}

const ray = new THREE.Ray();
const q = new THREE.Quaternion();
const z = new THREE.Vector3(0, 0, 1);
const n = new THREE.Vector3();
const d = new THREE.Vector3();
const out = {};
for (const m of meshes) {
  const vertices = m.position.length / 3;
  const ao = new Float32Array(vertices);
  for (let v = 0; v < vertices; v++) {
    n.fromArray(m.normal, v * 3).normalize();
    q.setFromUnitVectors(z, n);
    ray.origin.fromArray(m.position, v * 3).addScaledVector(n, 0.15);
    let open = 0;
    for (const dir of dirs) {
      ray.direction.copy(d.copy(dir).applyQuaternion(q));
      const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, REACH);
      // A near fold shades more than a far one.
      open += hit ? hit.distance / REACH : 1;
    }
    ao[v] = open / RAYS;
  }
  // Two passes of neighbour averaging take out the speckle.
  for (let pass = 0; pass < 2; pass++) {
    const sum = new Float32Array(vertices);
    const k = new Uint16Array(vertices);
    for (let i = 0; i < m.index.length; i += 3)
      for (let a = 0; a < 3; a++)
        for (let b = 0; b < 3; b++) {
          sum[m.index[i + a]] += ao[m.index[i + b]];
          k[m.index[i + a]]++;
        }
    for (let v = 0; v < vertices; v++) if (k[v]) ao[v] = sum[v] / k[v];
  }
  const bytes = Buffer.from(Array.from(ao, (x) => Math.round(Math.min(1, Math.max(0, x)) * 255)));
  out[m.name] = bytes.toString("base64");
  console.log(m.name, vertices, "vertices, mean", (ao.reduce((s, x) => s + x, 0) / vertices).toFixed(2));
}

const target = file.replace(/\.glb$/, ".ao.json");
writeFileSync(target, JSON.stringify(out));
console.log("wrote", target);
