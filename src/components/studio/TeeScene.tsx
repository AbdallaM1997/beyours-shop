"use client";

import { ContactShadows, Environment, Lightformer, Line, SoftShadows, useGLTF } from "@react-three/drei";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Garment } from "@/lib/garments";
import { GARMENT_MODELS, normalizeAngle, shortestTurn, TEE_MODEL, type Vec3 } from "@/lib/tee-3d";
import { patternOf, type Lighting, type LightPattern } from "@/lib/studio-scene";
import { lightPattern } from "./backdrop";
import { drawsInSoftware } from "./software-gl";
import { KNITTED, knitNormalMap, withKnit, type KnitLevel } from "./knit";

/** Picks the spot on the tee's fabric under a screen point: its texture coordinates (glTF: u across, v down the atlas). */
export type TeeApi = {
  hit: (clientX: number, clientY: number) => { uv: { x: number; y: number } } | null;
  /** The garment as it is on screen now, on a transparent background. */
  capture: () => HTMLCanvasElement;
};

/** The tee's texture: every fabric piece in the tee colour with its art (see tee-pattern.ts). */
export type TeeTexture = { canvas: HTMLCanvasElement; version: number };

type Props = {
  garment: Garment;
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
  /** The dashed turntable ring (only without a wall behind). */
  ring: boolean;
  /** Goes up each time the garment should knit itself again from the hem (0: never yet). */
  knitRun: number;
  /** Turn the garment once while it knits. */
  knitTurn: boolean;
  /** Stop drawing (off screen). */
  paused?: boolean;
  onApi: (api: TeeApi | null) => void;
};

/** Camera at zoom 1, a little above the tee looking slightly down, so the floor ring shows. */
const CAMERA_Z = 11;
const CAMERA_Y = 1.6;
const FLOOR_Y = -2.25;

/** Marks the meshes that cast shadows, so knitting can switch them off and on. */
const CASTS = { shadow: true };

/** How light the deepest folds stay (1 = no shade). */
const FOLD_SHADE = 0.56;

/**
 * What the picture costs to draw. Without a graphics card (`light`) a full-quality frame takes
 * seconds and freezes the page, so shadows on the cloth, sheen and easing go; colours stay.
 */
const FULL = { light: false, dpr: [1, 2] as [number, number], envMap: 256, floorShadow: 1024, sheen: 1, settleFrames: 6 };
const LIGHT = { light: true, dpr: 0.75, envMap: 64, floorShadow: 128, sheen: 0, settleFrames: 2 };
const quality = () => (drawsInSoftware() ? LIGHT : FULL);

const toV3 = (p: Vec3) => new THREE.Vector3(p.x, p.y, p.z);

type TeeParts = { cloth: THREE.BufferGeometry[]; collar: THREE.BufferGeometry[]; label: THREE.BufferGeometry[]; normalMap: THREE.Texture | null };

/** No baked shade file (a prepared garment has its shade in its vertex colours). */
const NO_AO = "data:application/json,%7B%7D";

/**
 * The garment's fabric pieces in tee coordinates. For the tee (moved into place, see TEE_MODEL)
 * only the model's seam normal map is kept: its colour texture has someone else's artwork on it.
 * The body and sleeves take our own texture (colour and prints); the collar rib is plain. A
 * prepared garment (hoodie) is already in place and in one piece: its plain trims sit on a plain
 * spot of the texture.
 */
function useTeeParts(garment: Garment): TeeParts {
  const model = GARMENT_MODELS[garment];
  const gltf = useGLTF(model.url);
  // Shade in the folds, baked once by scripts/bake-ao.mjs: a byte per vertex for each piece.
  const aoText = useLoader(THREE.FileLoader, model.ao ?? NO_AO) as string;
  const ao = useMemo(() => JSON.parse(aoText) as Record<string, string>, [aoText]);
  const parts = useMemo(() => {
    const m =
      garment === "tee"
        ? new THREE.Matrix4()
            .makeScale(TEE_MODEL.scale, TEE_MODEL.scale, TEE_MODEL.scale)
            .premultiply(new THREE.Matrix4().makeTranslation(-TEE_MODEL.origin.x * TEE_MODEL.scale, -TEE_MODEL.origin.y * TEE_MODEL.scale, -TEE_MODEL.origin.z * TEE_MODEL.scale))
        : new THREE.Matrix4();
    const out: TeeParts = { cloth: [], collar: [], label: [], normalMap: null };
    gltf.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const material = o.material as THREE.MeshStandardMaterial;
      const g = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(m);
      g.computeBoundingSphere();
      g.computeBoundingBox();
      const baked = ao[material.name];
      if (baked) {
        const bytes = Uint8Array.from(atob(baked), (c) => c.charCodeAt(0));
        const colors = new Float32Array(bytes.length * 3);
        // Open cloth stays as it is; deep in a fold or under the arm it drops to FOLD_SHADE.
        bytes.forEach((b, i) => colors.fill(FOLD_SHADE + (1 - FOLD_SHADE) * Math.pow(b / 255, 1.4), i * 3, i * 3 + 3));
        g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      } else if (g.getAttribute("color")) {
        // The prepared garment's shade, on the same curve.
        const c = g.getAttribute("color") as THREE.BufferAttribute;
        const colors = new Float32Array(c.count * 3);
        for (let i = 0; i < c.count; i++) colors.fill(FOLD_SHADE + (1 - FOLD_SHADE) * Math.pow(c.getX(i), 1.4), i * 3, i * 3 + 3);
        g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      }
      const into = garment !== "tee" ? out.cloth : material.name.startsWith(TEE_MODEL.label) ? out.label : material.name.startsWith(TEE_MODEL.collar) ? out.collar : out.cloth;
      into.push(g);
      out.normalMap ??= material.normalMap;
    });
    return out;
  }, [gltf, ao, garment]);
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

/** Seconds the garment takes to knit itself. */
const KNIT_SECONDS = 3.6;

function Tee({ garment, color, texture, angle, knitRun, knitTurn, onApi }: Pick<Props, "garment" | "color" | "texture" | "angle" | "knitRun" | "knitTurn" | "onApi">) {
  const group = useRef<THREE.Group>(null);
  const shown = useRef(angle);
  const parts = useTeeParts(garment);
  const map = useTeeMap(texture);
  const meshes = useRef<THREE.Mesh[]>([]);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const labels = useRef<THREE.Group>(null);
  const level = useMemo<KnitLevel>(() => ({ value: KNITTED }), []);
  // Seconds into the knitting, or null when finished. Picking another garment doesn't replay it.
  const knitting = useRef<number | null>(null);
  const lastRun = useRef(knitRun);
  const height = useMemo(() => {
    const boxes = [...parts.cloth, ...parts.collar].map((g) => g.boundingBox!);
    return { min: Math.min(...boxes.map((b) => b.min.y)), max: Math.max(...boxes.map((b) => b.max.y)) };
  }, [parts]);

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
      capture: () => {
        // Drawn and copied in one go: the browser clears the WebGL picture after each frame.
        gl.render(scene, camera);
        const c = document.createElement("canvas");
        c.width = gl.domElement.width;
        c.height = gl.domElement.height;
        c.getContext("2d")!.drawImage(gl.domElement, 0, 0);
        return c;
      },
    });
    return () => onApi(null);
  }, [camera, gl, scene, onApi]);

  // Ease towards the target angle the short way round, so buttons and the slider feel smooth.
  useFrame((_, delta) => {
    // The first frame after a rest counts the whole rest: treat it as one ordinary frame.
    const { light } = quality();
    const dt = Math.min(delta, light ? 0.6 : 0.1);
    const left = shortestTurn(shown.current, angle);
    // Close enough: land on it and stop drawing.
    shown.current = light || Math.abs(left) < 0.05 ? normalizeAngle(angle) : normalizeAngle(shown.current + left * (1 - Math.exp(-10 * dt)));
    if (shown.current !== normalizeAngle(angle)) invalidate();
    if (lastRun.current !== knitRun) {
      lastRun.current = knitRun;
      knitting.current = 0;
    }
    let turn = 0;
    if (knitting.current !== null) {
      // Slow frames (a busy phone) stretch it rather than skip rows.
      knitting.current += dt;
      const p = Math.min(1, knitting.current / KNIT_SECONDS);
      // The loose rows at the top (0.4) have to be knitted in too.
      level.value = p < 1 ? height.min + (height.max + 0.4 - height.min) * p : KNITTED;
      if (knitTurn) turn = 360 * p * p * (3 - 2 * p);
      if (p === 1) knitting.current = null;
      invalidate();
      // Cloth that isn't there yet casts no shadow.
      group.current?.traverse((o) => {
        if (o.userData.shadow) o.castShadow = p === 1;
      });
      if (labels.current) labels.current.visible = p === 1;
    }
    if (group.current) group.current.rotation.y = THREE.MathUtils.degToRad(shown.current + turn);
  });

  const materials = useFabric(color, map, parts.normalMap, GARMENT_MODELS[garment].knitRepeat, GARMENT_MODELS[garment].normalScale, level);

  return (
    <group ref={group}>
      {parts.cloth.map((g, i) => (
        <group key={i}>
          <mesh ref={(m) => void (meshes.current[i] = m!)} geometry={g} material={materials.outside} castShadow receiveShadow userData={CASTS} />
          <mesh geometry={g} material={materials.inside} receiveShadow />
        </group>
      ))}
      {parts.collar.map((g, i) => (
        <mesh key={i} geometry={g} material={materials.rib} castShadow receiveShadow userData={CASTS} />
      ))}
      <group ref={labels}>
        {parts.label.map((g, i) => (
          <mesh key={i} geometry={g} material={materials.label} />
        ))}
      </group>
    </group>
  );
}

/**
 * Cotton jersey: very rough with a light sheen (the fuzz that catches light at the edges; more of it
 * hazes blue and black tees), the
 * model's seam normals with our knit on top, and the baked fold shade as vertex colours.
 * The texture carries the colour; without it (first frame) the plain colour shows.
 */
function useFabric(color: string, map: THREE.Texture | null, normalMap: THREE.Texture | null, knitRepeat: number, normalScale: number, level: KnitLevel) {
  const knit = useMemo(() => knitNormalMap(), []);
  const materials = useMemo(() => {
    const cotton = (extra: THREE.MeshPhysicalMaterialParameters, repeat = knitRepeat) => {
      const m = new THREE.MeshPhysicalMaterial({ roughness: 0.94, sheen: 0.3 * quality().sheen, sheenRoughness: 0.75, sheenColor: new THREE.Color("#ffffff"), normalMap, normalScale: new THREE.Vector2(normalScale, normalScale), vertexColors: true, envMapIntensity: 0.9, ...extra });
      return normalMap ? withKnit(m, knit, repeat, level) : m;
    };
    return {
      outside: cotton({ side: THREE.FrontSide }),
      inside: cotton({ side: THREE.BackSide, sheen: 0.15 * quality().sheen, envMapIntensity: 0.5 }),
      // The rib runs the other way and has tighter stitches.
      rib: cotton({ side: THREE.DoubleSide }, knitRepeat * 1.6),
      label: new THREE.MeshStandardMaterial({ color: "#f4f1ea", roughness: 0.8, side: THREE.DoubleSide }),
    };
  }, [knit, normalMap, knitRepeat, normalScale, level]);

  useEffect(() => {
    const tint = new THREE.Color(color);
    materials.outside.map = map;
    materials.outside.color.set(map ? "#ffffff" : tint);
    materials.outside.needsUpdate = true;
    materials.inside.color.copy(tint).multiplyScalar(0.72);
    materials.rib.color.copy(tint);
  }, [materials, map, color]);

  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);
  useEffect(() => () => knit.dispose(), [knit]);
  return materials;
}

function CameraRig({ zoom, focus, angle, floor }: { zoom: number; focus: Vec3; angle: number; floor: boolean }) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const look = useRef(new THREE.Vector3(0, -0.45, 0));
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const before = camera.position.clone();
    const lookBefore = look.current.clone();
    const k = quality().light ? 1 : 1 - Math.exp(-8 * dt);
    // Zoomed in, the camera looks at the chest or upper back (where the tee's turn puts it); zoomed out, at the whole tee.
    const near = Math.min(1, Math.max(0, (zoom - 1) / 0.8));
    const spot = toV3(focus).applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(angle));
    // With the turntable on the floor it stands back; in front of a wall the garment fills the picture.
    const target = new THREE.Vector3(spot.x * near, THREE.MathUtils.lerp(floor ? -0.45 : -0.1, spot.y, near), 0);
    const distance = floor ? CAMERA_Z : CAMERA_Z * 0.86;
    const rise = floor ? CAMERA_Y : 0.5;
    camera.position.x += (target.x - camera.position.x) * k;
    camera.position.z += (distance / zoom - camera.position.z) * k;
    camera.position.y += (rise / zoom + target.y * 0.6 - camera.position.y) * k;
    look.current.lerp(target, k);
    camera.lookAt(look.current);
    // Keep drawing until it has settled.
    if (before.distanceTo(camera.position) + lookBefore.distanceTo(look.current) > 0.0005) invalidate();
  });
  return null;
}

/**
 * Lights. Each mood has a light map built in the scene from soft panels (no picture to download),
 * which gives the cotton its soft reflections, plus one key light that casts the shadows.
 */
function Lights({ lighting }: { lighting: Lighting }) {
  const pattern = patternOf(lighting);
  if (pattern) return <PatternLight key={pattern} pattern={pattern} />;
  const key = { castShadow: true, "shadow-mapSize": [2048, 2048] as [number, number], "shadow-bias": -0.0002, "shadow-normalBias": 0.04 };
  return lighting === "studio" ? (
    <>
      <Environment key="studio" resolution={quality().envMap} frames={1} environmentIntensity={0.72}>
        {/* A big softbox above the camera, strips either side, a rim light behind, a soft floor bounce. */}
        <Lightformer form="rect" intensity={2.2} position={[0, 5, 6]} scale={[9, 5, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={1.3} position={[-7, 1, 2]} scale={[2.5, 9, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={1} position={[7, 1, 2]} scale={[2.5, 9, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={1.6} position={[0, 3, -8]} scale={[10, 4, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.5} color="#e9e4f7" position={[0, -6, 0]} rotation-x={Math.PI / 2} scale={[12, 12, 1]} />
      </Environment>
      <directionalLight position={[-3.5, 5, 5]} intensity={2.3} {...key} />
      <directionalLight position={[5, 1.5, 5]} intensity={0.7} color="#f4f2ff" />
    </>
  ) : (
    <>
      <Environment key="sun" resolution={quality().envMap} frames={1} environmentIntensity={1}>
        {/* Warm sun, a wide blue sky, a dim warm ground. */}
        <Lightformer form="circle" intensity={6} color="#fff0d2" position={[7, 6, 4]} scale={2.5} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.9} color="#bcd4ff" position={[0, 9, 0]} rotation-x={Math.PI / 2} scale={[20, 20, 1]} />
        <Lightformer form="rect" intensity={0.35} color="#c7b89a" position={[0, -6, 0]} rotation-x={-Math.PI / 2} scale={[20, 20, 1]} />
      </Environment>
      <directionalLight position={[6, 5, 3]} intensity={2.6} color="#fff1d6" {...key} />
      {/* Sky light from the shaded side, so the front never goes dark. */}
      <directionalLight position={[-4, 2, 6]} intensity={1.1} color="#eef4ff" />
    </>
  );
}

/** Light through a window, blinds or leaves: a lamp that projects the pattern across the garment, over a dim soft fill. */
function PatternLight({ pattern }: { pattern: LightPattern }) {
  const map = useMemo(() => {
    const t = new THREE.CanvasTexture(lightPattern(pattern, 0.3));
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [pattern]);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <>
      <Environment resolution={quality().envMap} frames={1} environmentIntensity={0.75}>
        <Lightformer form="rect" intensity={1.8} position={[0, 5, 6]} scale={[9, 5, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={1.2} position={[-7, 1, 2]} scale={[2.5, 9, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.8} position={[7, 1, 2]} scale={[2.5, 9, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={1.4} position={[0, 3, -8]} scale={[10, 4, 1]} target={[0, 0, 0]} />
      </Environment>
      <spotLight
        position={[-4, 4, 9]}
        angle={0.36}
        penumbra={0.4}
        decay={0}
        intensity={3}
        color="#fffaf2"
        map={map}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0002}
        shadow-normalBias={0.04}
      />
      {/* Room light from the front: the pattern stays readable, the print inside its shadows too. */}
      <directionalLight position={[3, 1.5, 7]} intensity={0.9} color="#f7f5ff" />
    </>
  );
}

/** Draws again after anything about the picture changes (light maps, shadows and textures take a few frames to arrive), then lets the 3D rest. */
function Redraw() {
  const invalidate = useThree((s) => s.invalidate);
  // Every render of the scene is a change: the texture, colour, turn and light all come in as props.
  useEffect(() => invalidate(quality().settleFrames));
  return null;
}

/** Dashed ring on the floor, like the frame's turntable. */
function Ring({ color }: { color: string }) {
  const points = useMemo(() => new THREE.EllipseCurve(0, 0, 2.3, 2.3).getPoints(96).map((p) => new THREE.Vector3(p.x, FLOOR_Y, p.y)), []);
  return <Line points={points} color={color} lineWidth={2} dashed dashSize={0.18} gapSize={0.12} />;
}

// The tee opens first; the other garments load when picked.
useGLTF.preload(GARMENT_MODELS.tee.url);
useLoader.preload(THREE.FileLoader, GARMENT_MODELS.tee.ao!);

/** The WebGL canvas: the tee with its prints, lights and floor. Loaded only when the 3D view opens. */
export function TeeScene({ garment, color, ringColor, texture, angle, zoom, focus, lighting, ring, knitRun, knitTurn, paused, onApi }: Props) {
  const q = quality();
  return (
    <Canvas
      // Drawn only when something changes (see Redraw), which spares phone batteries.
      frameloop={paused ? "never" : "demand"}
      shadows={!q.light}
      camera={{ position: [0, CAMERA_Y, CAMERA_Z], fov: 30 }}
      dpr={q.dpr}
      // Photo-like colour that keeps the tee's real colour: the Khronos "PBR Neutral" curve rolls off
      // bright highlights softly like film, but unlike ACES it doesn't wash the brand blue towards violet.
      gl={{ antialias: !q.light, alpha: true, toneMapping: THREE.NeutralToneMapping, toneMappingExposure: 1.12 }}
    >
      {/* Shadows that soften the further they fall, like under a real softbox. */}
      {!q.light && <SoftShadows size={22} samples={12} focus={0.6} />}
      <CameraRig zoom={zoom} focus={focus} angle={angle} floor={ring} />
      <Lights lighting={lighting} />
      <Suspense fallback={null}>
        <Tee key={garment} garment={garment} color={color} texture={texture} angle={angle} knitRun={knitRun} knitTurn={knitTurn} onApi={onApi} />
        <Redraw />
      </Suspense>
      <Redraw />
      {ring && <Ring color={ringColor} />}
      <ContactShadows position={[0, FLOOR_Y, 0]} opacity={0.5} scale={7} blur={2.8} far={4.5} resolution={q.floorShadow} color="#1b1238" />
    </Canvas>
  );
}

