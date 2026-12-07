"use client";

import { ContactShadows, Line, useGLTF } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { normalizeAngle, shortestTurn, TEE_MODEL, type Vec3 } from "@/lib/tee-3d";

export type Lighting = "studio" | "sun";

/** Picks the spot on the tee's fabric under a screen point: its texture coordinates (glTF: u across, v down the atlas). */
export type TeeApi = {
  hit: (clientX: number, clientY: number) => { uv: { x: number; y: number } } | null;
};

/** The tee's texture: every fabric piece in the tee colour with its art (see tee-pattern.ts). */
export type TeeTexture = { canvas: HTMLCanvasElement; version: number };

type Props = {
  color: string;
  /** Ring under the tee (resolved theme colour). */
  ringColor: string;
  texture: TeeTexture | null;
  /** Degrees the tee is turned; the tee eases towards it. */
  angle: number;
  zoom: number;
  /** The spot to look at when zoomed in (tee coordinates). */
  focus: Vec3;
  lighting: Lighting;
  /** Stop drawing (off screen). */
  paused?: boolean;
  onApi: (api: TeeApi | null) => void;
};

/** Camera at zoom 1, a little above the tee looking slightly down, so the floor ring shows. */
const CAMERA_Z = 11;
const CAMERA_Y = 1.6;
const FLOOR_Y = -2.25;

const toV3 = (p: Vec3) => new THREE.Vector3(p.x, p.y, p.z);

type TeeParts = { cloth: THREE.BufferGeometry[]; collar: THREE.BufferGeometry[]; label: THREE.BufferGeometry[]; normalMap: THREE.Texture | null };

/**
 * The model's fabric pieces moved into tee coordinates (see TEE_MODEL). Only the model's seam
 * normal map is kept: its colour texture has someone else's artwork on it. The body and sleeves
 * take our own texture (colour and prints); the collar rib is plain.
 */
function useTeeParts(): TeeParts {
  const gltf = useGLTF(TEE_MODEL.url);
  const parts = useMemo(() => {
    const m = new THREE.Matrix4()
      .makeScale(TEE_MODEL.scale, TEE_MODEL.scale, TEE_MODEL.scale)
      .premultiply(new THREE.Matrix4().makeTranslation(-TEE_MODEL.origin.x * TEE_MODEL.scale, -TEE_MODEL.origin.y * TEE_MODEL.scale, -TEE_MODEL.origin.z * TEE_MODEL.scale));
    const out: TeeParts = { cloth: [], collar: [], label: [], normalMap: null };
    gltf.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const material = o.material as THREE.MeshStandardMaterial;
      const g = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(m);
      g.computeBoundingSphere();
      g.computeBoundingBox();
      (material.name.startsWith(TEE_MODEL.label) ? out.label : material.name.startsWith(TEE_MODEL.collar) ? out.collar : out.cloth).push(g);
      out.normalMap ??= material.normalMap;
    });
    return out;
  }, [gltf]);
  useEffect(() => () => [...parts.cloth, ...parts.collar, ...parts.label].forEach((g) => g.dispose()), [parts]);
  return parts;
}

/** The tee's texture as a three.js texture, updated in place whenever it is repainted. */
function useTeeMap(texture: TeeTexture | null) {
  const canvas = texture?.canvas;
  const map = useMemo(() => {
    if (!canvas) return null;
    const t = new THREE.CanvasTexture(canvas);
    // glTF texture coordinates start at the top left.
    t.flipY = false;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, [canvas]);
  useEffect(() => {
    if (map) map.needsUpdate = true;
  }, [map, texture?.version]);
  useEffect(() => () => map?.dispose(), [map]);
  return map;
}

function Tee({ color, texture, angle, onApi }: Pick<Props, "color" | "texture" | "angle" | "onApi">) {
  const group = useRef<THREE.Group>(null);
  const shown = useRef(angle);
  const parts = useTeeParts();
  const map = useTeeMap(texture);
  const inside = useMemo(() => new THREE.Color(color).multiplyScalar(0.72), [color]);
  const meshes = useRef<THREE.Mesh[]>([]);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);

  // Hit tests for editing on the tee: where on the fabric (texture coordinates) a screen point lands.
  useEffect(() => {
    const raycaster = new THREE.Raycaster();
    onApi({
      hit: (x, y) => {
        const r = gl.domElement.getBoundingClientRect();
        raycaster.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
        const hit = raycaster.intersectObjects(meshes.current.filter(Boolean), false)[0];
        return hit?.uv ? { uv: { x: hit.uv.x, y: hit.uv.y } } : null;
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
  const fabric = { roughness: 0.9, sheen: 1, sheenRoughness: 0.6, sheenColor: "#ffffff", normalMap: parts.normalMap, normalScale };

  return (
    <group ref={group}>
      {parts.cloth.map((g, i) => (
        <group key={i}>
          <mesh ref={(m) => void (meshes.current[i] = m!)} geometry={g} castShadow receiveShadow>
            {/* The texture carries the colour; without it (first frame) the plain colour shows. */}
            <meshPhysicalMaterial key={map ? "map" : "plain"} {...fabric} color={map ? "#ffffff" : color} map={map} side={THREE.FrontSide} />
          </mesh>
          <mesh geometry={g}>
            <meshStandardMaterial color={inside} roughness={1} normalMap={parts.normalMap} side={THREE.BackSide} />
          </mesh>
        </group>
      ))}
      {parts.collar.map((g, i) => (
        <mesh key={i} geometry={g} castShadow>
          <meshPhysicalMaterial {...fabric} color={color} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {parts.label.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshStandardMaterial color="#f4f1ea" roughness={0.8} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

function CameraRig({ zoom, focus, angle }: { zoom: number; focus: Vec3; angle: number }) {
  const camera = useThree((s) => s.camera);
  const look = useRef(new THREE.Vector3(0, -0.45, 0));
  useFrame((_, dt) => {
    const k = 1 - Math.exp(-8 * dt);
    // Zoomed in, the camera looks at the chest or upper back (where the tee's turn puts it); zoomed out, at the whole tee.
    const near = Math.min(1, Math.max(0, (zoom - 1) / 0.8));
    const spot = toV3(focus).applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(angle));
    const target = new THREE.Vector3(spot.x * near, THREE.MathUtils.lerp(-0.45, spot.y, near), 0);
    camera.position.x += (target.x - camera.position.x) * k;
    camera.position.z += (CAMERA_Z / zoom - camera.position.z) * k;
    camera.position.y += (CAMERA_Y / zoom + target.y * 0.6 - camera.position.y) * k;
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

/** The WebGL canvas: the tee with its prints, lights and floor. Loaded only when the 3D view opens. */
export function TeeScene({ color, ringColor, texture, angle, zoom, focus, lighting, paused, onApi }: Props) {
  return (
    <Canvas frameloop={paused ? "never" : "always"} shadows camera={{ position: [0, CAMERA_Y, CAMERA_Z], fov: 30 }} dpr={[1, 2]} gl={{ antialias: true, alpha: true }}>
      <CameraRig zoom={zoom} focus={focus} angle={angle} />
      <Lights lighting={lighting} />
      <Suspense fallback={null}>
        <Tee color={color} texture={texture} angle={angle} onApi={onApi} />
      </Suspense>
      <Ring color={ringColor} />
      <ContactShadows position={[0, FLOOR_Y, 0]} opacity={0.35} scale={7} blur={2.4} far={4} />
    </Canvas>
  );
}

