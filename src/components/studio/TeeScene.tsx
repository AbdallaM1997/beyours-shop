"use client";

import { ContactShadows, Line } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { TEE_PATH } from "@/components/ui/TeeShape";
import { normalizeAngle, printAreaWorld, PRINT_OFFSET, shortestTurn, TEE_BEVEL, TEE_DEPTH, teePathCommands, WORLD_SCALE } from "@/lib/tee-3d";
import { TEE_VIEWBOX, type StudioSide } from "@/lib/studio";

export type Lighting = "studio" | "sun";

type Props = {
  color: string;
  /** Ring under the tee (resolved theme colour). */
  ringColor: string;
  prints: Partial<Record<StudioSide, HTMLCanvasElement>>;
  /** Degrees the tee is turned; the tee eases towards it. */
  angle: number;
  zoom: number;
  lighting: Lighting;
};

/** Camera at zoom 1, a little above the tee looking slightly down, so the floor ring shows. */
const CAMERA_Z = 11;
const CAMERA_Y = 1.6;
const LOOK_AT = new THREE.Vector3(0, -0.45, 0);
const FLOOR_Y = -2.25;

function teeGeometry() {
  const shape = new THREE.Shape();
  for (const c of teePathCommands(TEE_PATH)) {
    if (c.op === "M") shape.moveTo(c.x, c.y);
    else if (c.op === "L") shape.lineTo(c.x, c.y);
    else if (c.op === "Q") shape.quadraticCurveTo(c.cx, c.cy, c.x, c.y);
    else shape.closePath();
  }
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: TEE_DEPTH,
    bevelEnabled: true,
    bevelThickness: TEE_BEVEL.thickness,
    bevelSize: TEE_BEVEL.size,
    bevelSegments: TEE_BEVEL.segments,
    curveSegments: 24,
  });
  g.translate(0, 0, -TEE_DEPTH / 2);
  g.computeVertexNormals();
  return g;
}

/** The neckline as points in world units (the back one sits higher, like a real tee). */
function collarPoints(dip: number, z: number) {
  const p = (x: number, y: number) => new THREE.Vector3((x - TEE_VIEWBOX.width / 2) * WORLD_SCALE, (TEE_VIEWBOX.height / 2 - y) * WORLD_SCALE, z);
  return new THREE.QuadraticBezierCurve3(p(165, 10), p(200, dip), p(235, 10)).getPoints(24);
}

function Print({ canvas, side }: { canvas: HTMLCanvasElement; side: StudioSide }) {
  const texture = useMemo(() => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [canvas]);
  useEffect(() => () => texture.dispose(), [texture]);
  const a = printAreaWorld();
  const front = side === "front";
  return (
    <mesh position={[a.x, a.y, front ? PRINT_OFFSET : -PRINT_OFFSET]} rotation={[0, front ? 0 : Math.PI, 0]}>
      <planeGeometry args={[a.width, a.height]} />
      <meshStandardMaterial map={texture} transparent depthWrite={false} roughness={0.9} />
    </mesh>
  );
}

function Tee({ color, prints, angle }: Pick<Props, "color" | "prints" | "angle">) {
  const group = useRef<THREE.Group>(null);
  const shown = useRef(angle);
  const geometry = useMemo(teeGeometry, []);
  const collars = useMemo(() => ({ front: collarPoints(50, PRINT_OFFSET), back: collarPoints(24, -PRINT_OFFSET) }), []);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // Ease towards the target angle the short way round, so buttons and the slider feel smooth.
  useFrame((_, dt) => {
    shown.current = normalizeAngle(shown.current + shortestTurn(shown.current, angle) * (1 - Math.exp(-12 * dt)));
    if (group.current) group.current.rotation.y = THREE.MathUtils.degToRad(shown.current);
  });

  return (
    <group ref={group}>
      <mesh geometry={geometry} castShadow>
        <meshStandardMaterial color={color} roughness={0.85} metalness={0} />
      </mesh>
      <Line points={collars.front} color="black" lineWidth={3} />
      <Line points={collars.back} color="black" lineWidth={3} />
      {prints.front && <Print canvas={prints.front} side="front" />}
      {prints.back && <Print canvas={prints.back} side="back" />}
    </group>
  );
}

function CameraZoom({ zoom }: { zoom: number }) {
  const camera = useThree((s) => s.camera);
  useFrame((_, dt) => {
    const k = 1 - Math.exp(-10 * dt);
    camera.position.z += (CAMERA_Z / zoom - camera.position.z) * k;
    camera.position.y += (CAMERA_Y / zoom - camera.position.y) * k;
    camera.lookAt(LOOK_AT);
  });
  return null;
}

function Lights({ lighting }: { lighting: Lighting }) {
  return lighting === "studio" ? (
    <>
      <ambientLight intensity={1.2} />
      <directionalLight position={[3, 4, 6]} intensity={1.6} />
      <directionalLight position={[-4, 2, -6]} intensity={1} />
    </>
  ) : (
    <>
      <ambientLight intensity={0.45} />
      <directionalLight position={[6, 4, 3]} intensity={2.8} />
      <directionalLight position={[-5, 1, -4]} intensity={0.6} />
    </>
  );
}

/** Dashed ring on the floor, like the frame's turntable. */
function Ring({ color }: { color: string }) {
  const points = useMemo(() => new THREE.EllipseCurve(0, 0, 2.3, 2.3).getPoints(96).map((p) => new THREE.Vector3(p.x, FLOOR_Y, p.y)), []);
  return <Line points={points} color={color} lineWidth={2} dashed dashSize={0.18} gapSize={0.12} />;
}

/** The WebGL canvas: the tee, its prints, lights and floor. Loaded only when the 3D view opens. */
export function TeeScene({ color, ringColor, prints, angle, zoom, lighting }: Props) {
  return (
    <Canvas camera={{ position: [0, CAMERA_Y, CAMERA_Z], fov: 30 }} dpr={[1, 2]} gl={{ antialias: true, alpha: true }}>
      <CameraZoom zoom={zoom} />
      <Lights lighting={lighting} />
      <Tee color={color} prints={prints} angle={angle} />
      <Ring color={ringColor} />
      <ContactShadows position={[0, FLOOR_Y, 0]} opacity={0.35} scale={7} blur={2.4} far={4} />
    </Canvas>
  );
}
