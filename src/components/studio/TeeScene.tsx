"use client";

import { ContactShadows, Line } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { DecalGeometry } from "three/examples/jsm/geometries/DecalGeometry.js";
import { isSleeve, STUDIO_SIDES, type StudioSide } from "@/lib/studio";
import {
  bodyPoint,
  neckPoint,
  normalizeAngle,
  projector,
  shortestTurn,
  SLEEVE,
  sleevePoint,
  type SleeveSide,
  type Vec3,
} from "@/lib/tee-3d";

export type Lighting = "studio" | "sun";

/** Picks a point on the tee from screen coordinates, in tee coordinates (see tee-3d.ts). */
export type TeeApi = {
  hit: (clientX: number, clientY: number) => { point: Vec3; normal: Vec3 } | null;
  ray: (clientX: number, clientY: number) => { origin: Vec3; dir: Vec3 };
};

export type PrintTexture = { canvas: HTMLCanvasElement; version: number };

type Props = {
  color: string;
  /** Ring under the tee (resolved theme colour). */
  ringColor: string;
  prints: Partial<Record<StudioSide, PrintTexture>>;
  /** Degrees the tee is turned; the tee eases towards it. */
  angle: number;
  zoom: number;
  /** The print area to look at when zoomed in (tee coordinates), and how far above it the camera rises. */
  focus: Vec3;
  lift: number;
  lighting: Lighting;
  onApi: (api: TeeApi | null) => void;
};

/** Camera at zoom 1, a little above the tee looking slightly down, so the floor ring shows. */
const CAMERA_Z = 11;
const CAMERA_Y = 1.6;
const FLOOR_Y = -2.25;
const SLEEVES: SleeveSide[] = ["leftSleeve", "rightSleeve"];

const toV3 = (p: Vec3) => new THREE.Vector3(p.x, p.y, p.z);

/**
 * A knitted-jersey normal map drawn once: little V-shaped stitches in columns, so the cloth (and
 * the print on it) catches the light like real cotton.
 */
function knitTexture() {
  const n = 64;
  const h = (x: number, y: number) => {
    const col = ((x % 8) + 8) % 8;
    const lean = col < 4 ? col : 7 - col;
    return 0.5 + 0.5 * Math.cos(((col - 3.5) / 8) * Math.PI * 2) * 0.6 + 0.4 * Math.sin(((y + lean * 1.5) / 8) * Math.PI * 2);
  };
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = (h(x - 1, y) - h(x + 1, y)) * 1.4;
      const dy = (h(x, y - 1) - h(x, y + 1)) * 1.4;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * n + x) * 4;
      img.data[i] = ((dx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/**
 * A grid surface from a point function, wrapped round in u (no seam in the shading) and open in v.
 * `uvScale` sets how many knit tiles cover it.
 */
function gridGeometry(point: (u: number, v: number) => Vec3, nu: number, nv: number, uvScale: [number, number]) {
  const pos: number[] = [];
  const uv: number[] = [];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const p = point((i % nu) / nu, j / nv);
      pos.push(p.x, p.y, p.z);
      uv.push((i / nu) * uvScale[0], (j / nv) * uvScale[1]);
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + nu + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // The first and last columns are the same place: share their normals so no seam shows.
  const nrm = g.getAttribute("normal") as THREE.BufferAttribute;
  for (let j = 0; j <= nv; j++) {
    const a = j * (nu + 1);
    const b = a + nu;
    const avg = new THREE.Vector3(nrm.getX(a) + nrm.getX(b), nrm.getY(a) + nrm.getY(b), nrm.getZ(a) + nrm.getZ(b)).normalize();
    nrm.setXYZ(a, avg.x, avg.y, avg.z);
    nrm.setXYZ(b, avg.x, avg.y, avg.z);
  }
  return g;
}

/**
 * Body and sleeves. The body's θ runs the other way round from tee-3d's angle so the triangles
 * face outwards.
 */
function teeGeometries() {
  const body = gridGeometry((u, t) => bodyPoint(-u * Math.PI * 2, t), 144, 110, [44, 40]);
  const sleeves = Object.fromEntries(
    SLEEVES.map((side) => {
      const dirSign = side === "leftSleeve" ? 1 : -1;
      return [side, gridGeometry((u, w) => sleevePoint(side, dirSign * u * Math.PI * 2, SLEEVE.start + w * (SLEEVE.length - SLEEVE.start)), 64, 28, [16, 12])];
    }),
  ) as Record<SleeveSide, THREE.BufferGeometry>;
  return { body, sleeves };
}

/** A closed loop through points, as a thin tube (hems, collar). */
function loopTube(points: Vec3[], radius: number) {
  const curve = new THREE.CatmullRomCurve3(points.map(toV3), true);
  return new THREE.TubeGeometry(curve, points.length * 2, radius, 10, true);
}

function ringPoints(fn: (a: number) => Vec3, n = 72) {
  return Array.from({ length: n }, (_, i) => fn((i / n) * Math.PI * 2));
}

/** Pushes a point out from the axis that goes through `centre` (for stitch lines just above the cloth). */
const lift = (p: Vec3, centre: Vec3, k: number): Vec3 => ({ x: centre.x + (p.x - centre.x) * k, y: p.y, z: centre.z + (p.z - centre.z) * k });

function Print({ target, side, texture }: { target: THREE.BufferGeometry; side: StudioSide; texture: PrintTexture }) {
  const geometry = useMemo(() => {
    const pr = projector(side);
    const basis = new THREE.Matrix4().makeBasis(toV3(pr.right), toV3(pr.up), toV3(pr.normal));
    const mesh = new THREE.Mesh(target);
    mesh.updateMatrixWorld();
    return new DecalGeometry(mesh, toV3(pr.centre), new THREE.Euler().setFromRotationMatrix(basis), new THREE.Vector3(pr.width, pr.height, pr.depth));
  }, [target, side]);
  const map = useMemo(() => {
    const t = new THREE.CanvasTexture(texture.canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, [texture.canvas]);
  useEffect(() => {
    map.needsUpdate = true;
  }, [map, texture.version]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <mesh geometry={geometry} renderOrder={2}>
      <meshStandardMaterial map={map} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-4} roughness={0.7} />
    </mesh>
  );
}

function Tee({ color, prints, angle, onApi }: Pick<Props, "color" | "prints" | "angle" | "onApi">) {
  const group = useRef<THREE.Group>(null);
  const shown = useRef(angle);
  const geo = useMemo(teeGeometries, []);
  const knit = useMemo(knitTexture, []);
  const extras = useMemo(() => {
    const hem = ringPoints((a) => bodyPoint(-a, 0));
    const neck = ringPoints((a) => {
      const p = neckPoint(-a);
      return { ...p, y: p.y + 0.015 };
    });
    const sleeveHems = SLEEVES.map((s) => ringPoints((a) => sleevePoint(s, a, SLEEVE.length), 48));
    const centre = { x: 0, y: 0, z: 0 };
    const stitches = [
      ringPoints((a) => lift(bodyPoint(-a, 0.03), centre, 1.004), 120),
      ringPoints((a) => lift(bodyPoint(-a, 0.045), centre, 1.004), 120),
      ...SLEEVES.map((s) => ringPoints((a) => sleevePoint(s, a, SLEEVE.length - 0.08), 64)),
      ringPoints((a) => {
        const p = neckPoint(-a);
        return lift({ ...p, y: p.y - 0.09 + 0.03 * Math.max(0, Math.sin(-a)) }, { x: 0, y: 0, z: -0.03 }, 1.12);
      }, 96),
    ].map((pts) => [...pts, pts[0]].map(toV3));
    return { hem: loopTube(hem, 0.022), collar: loopTube(neck, 0.055), sleeveHems: sleeveHems.map((p) => loopTube(p, 0.02)), stitches };
  }, []);
  useEffect(
    () => () => {
      geo.body.dispose();
      SLEEVES.forEach((s) => geo.sleeves[s].dispose());
      extras.hem.dispose();
      extras.collar.dispose();
      extras.sleeveHems.forEach((g) => g.dispose());
      knit.dispose();
    },
    [geo, extras, knit],
  );

  const inside = useMemo(() => new THREE.Color(color).multiplyScalar(0.72), [color]);
  const meshes = useRef<THREE.Mesh[]>([]);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);

  // Hit tests for editing on the tee, in tee coordinates (the tee turns, so its matrix is used).
  useEffect(() => {
    const raycaster = new THREE.Raycaster();
    const toRay = (clientX: number, clientY: number) => {
      const r = gl.domElement.getBoundingClientRect();
      raycaster.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
      const inv = group.current!.matrixWorld.clone().invert();
      const origin = raycaster.ray.origin.clone().applyMatrix4(inv);
      const dir = raycaster.ray.direction.clone().transformDirection(inv);
      return { origin, dir };
    };
    onApi({
      ray: (x, y) => {
        const { origin, dir } = toRay(x, y);
        return { origin: { x: origin.x, y: origin.y, z: origin.z }, dir: { x: dir.x, y: dir.y, z: dir.z } };
      },
      hit: (x, y) => {
        if (!group.current) return null;
        toRay(x, y);
        const hit = raycaster.intersectObjects(meshes.current, false)[0];
        if (!hit?.face) return null;
        const point = group.current.worldToLocal(hit.point.clone());
        // Face normals are in the mesh's own space, which is the tee's.
        const n = hit.face.normal.clone();
        // Seen from inside (through the neck or hem): flip so it points at the camera.
        const local = toRay(x, y).dir;
        if (n.dot(local) > 0) n.negate();
        return { point: { x: point.x, y: point.y, z: point.z }, normal: { x: n.x, y: n.y, z: n.z } };
      },
    });
    return () => onApi(null);
  }, [camera, gl, onApi]);

  // Ease towards the target angle the short way round, so buttons and the slider feel smooth.
  useFrame((_, dt) => {
    shown.current = normalizeAngle(shown.current + shortestTurn(shown.current, angle) * (1 - Math.exp(-10 * dt)));
    if (group.current) group.current.rotation.y = THREE.MathUtils.degToRad(shown.current);
  });

  const cloth = { color, roughness: 0.92, sheen: 1, sheenRoughness: 0.55, sheenColor: "#ffffff", normalMap: knit, normalScale: new THREE.Vector2(0.45, 0.45) };

  return (
    <group ref={group}>
      <mesh ref={(m) => void (m && (meshes.current[0] = m))} geometry={geo.body} castShadow receiveShadow>
        <meshPhysicalMaterial {...cloth} side={THREE.FrontSide} />
        {STUDIO_SIDES.filter((s) => !isSleeve(s) && prints[s]).map((s) => (
          <Print key={s} target={geo.body} side={s} texture={prints[s]!} />
        ))}
      </mesh>
      <mesh geometry={geo.body}>
        <meshStandardMaterial color={inside} roughness={1} side={THREE.BackSide} />
      </mesh>
      {SLEEVES.map((s, i) => (
        <group key={s}>
          <mesh ref={(m) => void (m && (meshes.current[i + 1] = m))} geometry={geo.sleeves[s]} castShadow receiveShadow>
            <meshPhysicalMaterial {...cloth} side={THREE.FrontSide} />
            {prints[s] && <Print target={geo.sleeves[s]} side={s} texture={prints[s]!} />}
          </mesh>
          <mesh geometry={geo.sleeves[s]}>
            <meshStandardMaterial color={inside} roughness={1} side={THREE.BackSide} />
          </mesh>
          <mesh geometry={extras.sleeveHems[i]} castShadow>
            <meshPhysicalMaterial {...cloth} />
          </mesh>
        </group>
      ))}
      <mesh geometry={extras.hem} castShadow>
        <meshPhysicalMaterial {...cloth} />
      </mesh>
      <mesh geometry={extras.collar} castShadow>
        <meshPhysicalMaterial {...cloth} normalScale={new THREE.Vector2(1.2, 1.2)} />
      </mesh>
      {extras.stitches.map((pts, i) => (
        <Line key={i} points={pts} color="black" transparent opacity={0.35} lineWidth={1.2} dashed dashSize={0.035} gapSize={0.025} />
      ))}
    </group>
  );
}

function CameraRig({ zoom, focus, lift, angle }: { zoom: number; focus: Vec3; lift: number; angle: number }) {
  const camera = useThree((s) => s.camera);
  const look = useRef(new THREE.Vector3(0, -0.45, 0));
  useFrame((_, dt) => {
    const k = 1 - Math.exp(-8 * dt);
    // Zoomed in, the camera looks at the chosen area (where the tee's turn puts it); zoomed out, at the whole tee.
    const near = Math.min(1, Math.max(0, (zoom - 1) / 0.8));
    const spot = toV3(focus).applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(angle));
    const target = new THREE.Vector3(spot.x * near, THREE.MathUtils.lerp(-0.45, spot.y, near), 0);
    camera.position.x += (target.x - camera.position.x) * k;
    camera.position.z += (CAMERA_Z / zoom - camera.position.z) * k;
    camera.position.y += (CAMERA_Y / zoom + target.y * 0.6 + lift * near - camera.position.y) * k;
    look.current.lerp(target, k);
    camera.lookAt(look.current);
  });
  return null;
}

function Lights({ lighting }: { lighting: Lighting }) {
  const key = { castShadow: true, "shadow-mapSize": [1024, 1024] as [number, number], "shadow-bias": -0.0004, "shadow-normalBias": 0.03 };
  return lighting === "studio" ? (
    <>
      <hemisphereLight args={["#ffffff", "#c9c3dc", 1.1]} />
      <directionalLight position={[3, 5, 6]} intensity={1.7} {...key} />
      <directionalLight position={[-5, 2, 3]} intensity={0.55} />
      <directionalLight position={[0, 3, -7]} intensity={0.9} />
    </>
  ) : (
    <>
      <hemisphereLight args={["#fff6e0", "#6d6a80", 0.55]} />
      <directionalLight position={[6, 5, 3]} intensity={3} color="#fff1d6" {...key} />
      <directionalLight position={[-5, 1, -4]} intensity={0.5} color="#bcd4ff" />
    </>
  );
}

/** Dashed ring on the floor, like the frame's turntable. */
function Ring({ color }: { color: string }) {
  const points = useMemo(() => new THREE.EllipseCurve(0, 0, 2.3, 2.3).getPoints(96).map((p) => new THREE.Vector3(p.x, FLOOR_Y, p.y)), []);
  return <Line points={points} color={color} lineWidth={2} dashed dashSize={0.18} gapSize={0.12} />;
}

/** The WebGL canvas: the tee, its prints, lights and floor. Loaded only when the 3D view opens. */
export function TeeScene({ color, ringColor, prints, angle, zoom, focus, lift, lighting, onApi }: Props) {
  return (
    <Canvas shadows camera={{ position: [0, CAMERA_Y, CAMERA_Z], fov: 30 }} dpr={[1, 2]} gl={{ antialias: true, alpha: true }}>
      <CameraRig zoom={zoom} focus={focus} lift={lift} angle={angle} />
      <Lights lighting={lighting} />
      <Tee color={color} prints={prints} angle={angle} onApi={onApi} />
      <Ring color={ringColor} />
      <ContactShadows position={[0, FLOOR_Y, 0]} opacity={0.35} scale={7} blur={2.4} far={4} />
    </Canvas>
  );
}

