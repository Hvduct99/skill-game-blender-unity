"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";

export const CREAM = "#FFF1DC";
export const TRIM = "#FFFFFF";
export const WOOD = "#8A5A3C";
export const DARK = "#44332B";
export const LEAF = "#6F8F4E";

export interface PartProps {
  base: string;
  deep: string;
  running: boolean;
}

export function Mat({ color, glow = 0 }: { color: string; glow?: number }) {
  return (
    <meshStandardMaterial
      color={color}
      roughness={0.75}
      flatShading
      emissive={color}
      emissiveIntensity={glow}
    />
  );
}

export function Box({
  size,
  at,
  color,
  glow,
}: {
  size: [number, number, number];
  at: [number, number, number];
  color: string;
  glow?: number;
}) {
  return (
    <mesh position={at} castShadow receiveShadow>
      <boxGeometry args={size} />
      <Mat color={color} glow={glow} />
    </mesh>
  );
}

/** Khối kéo dài theo trục z từ một mặt cắt 2D, canh giữa theo z. */
export function Prism({
  points,
  depth,
  color,
  at = [0, 0, 0],
}: {
  points: [number, number][];
  depth: number;
  color: string;
  at?: [number, number, number];
}) {
  const geometry = useMemo(() => {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    g.translate(0, 0, -depth / 2);
    return g;
  }, [points, depth]);
  return (
    <mesh geometry={geometry} position={at} castShadow receiveShadow>
      <Mat color={color} />
    </mesh>
  );
}

export function Smoke({ at, active }: { at: [number, number, number]; active: boolean }) {
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    group.current?.children.forEach((puff, i) => {
      const t = (clock.elapsedTime * 0.35 + i / 3) % 1;
      puff.position.set(t * 0.5, t * 2.2, 0);
      puff.scale.setScalar(0.15 + Math.sin(t * Math.PI) * 0.4);
    });
  });
  if (!active) return null;
  return (
    <group ref={group} position={at}>
      {[0, 1, 2].map((i) => (
        <mesh key={i}>
          <icosahedronGeometry args={[0.7, 0]} />
          <meshBasicMaterial color="#FFFFFF" transparent opacity={0.85} />
        </mesh>
      ))}
    </group>
  );
}

export function useSpin(active: boolean, speed: number, axis: "y" | "z") {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (active && ref.current) ref.current.rotation[axis] += Math.min(delta, 0.1) * speed;
  });
  return ref;
}
