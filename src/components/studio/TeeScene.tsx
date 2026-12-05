"use client";

import { ContactShadows, Line, useGLTF } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { DecalGeometry } from "three/examples/jsm/geometries/DecalGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { STUDIO_SIDES, type StudioSide } from "@/lib/studio";
import { normalizeAngle, projector, shortestTurn, TEE_MODEL, type Vec3 } from "@/lib/tee-3d";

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

const toV3 = (p: Vec3) => new THREE.Vector3(p.x, p.y, p.z);

type TeeParts = { cloth: THREE.BufferGeometry[]; label: THREE.BufferGeometry[]; normalMap: THREE.Texture | null };

/**
 * The model's fabric pieces moved into tee coordinates (see TEE_MODEL), so the prints, hit tests
 * and the tee's turn all work in one space. Only the model's seam normal map is kept: its colour
 * texture has someone else's artwork on it, and the cloth takes the chosen colour.
 */
function useTeeParts(): TeeParts {
  const gltf = useGLTF(TEE_MODEL.url);
  const parts = useMemo(() => {
    const m = new THREE.Matrix4()
      .makeScale(TEE_MODEL.scale, TEE_MODEL.scale, TEE_MODEL.scale)
      .premultiply(new THREE.Matrix4().makeTranslation(-TEE_MODEL.origin.x * TEE_MODEL.scale, -TEE_MODEL.origin.y * TEE_MODEL.scale, -TEE_MODEL.origin.z * TEE_MODEL.scale));
    const out: TeeParts = { cloth: [], label: [], normalMap: null };
    gltf.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const material = o.material as THREE.MeshStandardMaterial;
      const g = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(m);
      g.computeBoundingSphere();
      g.computeBoundingBox();
      (material.name.startsWith(TEE_MODEL.label) ? out.label : out.cloth).push(g);
      out.normalMap ??= material.normalMap;
    });
    return out;
  }, [gltf]);
  useEffect(() => () => [...parts.cloth, ...parts.label].forEach((g) => g.dispose()), [parts]);
  return parts;
}

function Print({ targets, side, texture }: { targets: THREE.BufferGeometry[]; side: StudioSide; texture: PrintTexture }) {
  const geometry = useMemo(() => {
    const pr = projector(side);
    const basis = new THREE.Matrix4().makeBasis(toV3(pr.right), toV3(pr.up), toV3(pr.normal));
    const box = new THREE.Box3().setFromCenterAndSize(toV3(pr.centre), new THREE.Vector3(1, 1, 1).multiplyScalar(Math.max(pr.width, pr.height, pr.depth) * 1.5));
    // One decal per fabric piece the print box reaches, merged into one mesh.
    const pieces = targets
      .filter((g) => g.boundingBox?.intersectsBox(box))
      .map((g) => {
        const mesh = new THREE.Mesh(g);
        mesh.updateMatrixWorld();
        return new DecalGeometry(mesh, toV3(pr.centre), new THREE.Euler().setFromRotationMatrix(basis), new THREE.Vector3(pr.width, pr.height, pr.depth));
      });
    // A piece the box only grazes gives an empty decal (no attributes), which can't be merged.
    const filled = pieces.filter((p) => (p.getAttribute("position")?.count ?? 0) > 0);
    const merged = (filled.length ? mergeGeometries(filled) : null) ?? new THREE.BufferGeometry();
    pieces.forEach((p) => p.dispose());
    return merged;
  }, [targets, side]);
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
  const parts = useTeeParts();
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
        const local = toRay(x, y).dir;
        const hit = raycaster.intersectObjects(meshes.current.filter(Boolean), false)[0];
        if (!hit?.face) return null;
        const point = group.current.worldToLocal(hit.point.clone());
        // Face normals are in the mesh's own space, which is the tee's.
        const n = hit.face.normal.clone();
        // Seen from inside (through the neck or hem): flip so it points at the camera.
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

  const normalScale = useMemo(() => new THREE.Vector2(0.8, 0.8), []);
  const cloth = { color, roughness: 0.9, sheen: 1, sheenRoughness: 0.6, sheenColor: "#ffffff", normalMap: parts.normalMap, normalScale };

  return (
    <group ref={group}>
      {parts.cloth.map((g, i) => (
        <group key={i}>
          <mesh ref={(m) => void (meshes.current[i] = m!)} geometry={g} castShadow receiveShadow>
            <meshPhysicalMaterial {...cloth} side={THREE.FrontSide} />
          </mesh>
          <mesh geometry={g}>
            <meshStandardMaterial color={inside} roughness={1} normalMap={parts.normalMap} side={THREE.BackSide} />
          </mesh>
        </group>
      ))}
      {parts.label.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshStandardMaterial color="#f4f1ea" roughness={0.8} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {STUDIO_SIDES.filter((s) => prints[s]).map((s) => (
        <Print key={s} targets={parts.cloth} side={s} texture={prints[s]!} />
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

useGLTF.preload(TEE_MODEL.url);

/** The WebGL canvas: the tee, its prints, lights and floor. Loaded only when the 3D view opens. */
export function TeeScene({ color, ringColor, prints, angle, zoom, focus, lift, lighting, onApi }: Props) {
  return (
    <Canvas shadows camera={{ position: [0, CAMERA_Y, CAMERA_Z], fov: 30 }} dpr={[1, 2]} gl={{ antialias: true, alpha: true }}>
      <CameraRig zoom={zoom} focus={focus} lift={lift} angle={angle} />
      <Lights lighting={lighting} />
      <Suspense fallback={null}>
        <Tee color={color} prints={prints} angle={angle} onApi={onApi} />
      </Suspense>
      <Ring color={ringColor} />
      <ContactShadows position={[0, FLOOR_Y, 0]} opacity={0.35} scale={7} blur={2.4} far={4} />
    </Canvas>
  );
}

