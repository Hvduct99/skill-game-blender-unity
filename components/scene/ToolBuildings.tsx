"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { Box, CREAM, DARK, Mat, Prism, Smoke, TRIM, useSpin, WOOD, type PartProps } from "./parts";

const GLOW = "#FFB454";

/** Unity Factory: xưởng mái vòm, băng chuyền đưa các khối ra ngoài. */
export function Assembly({ base, deep, running }: PartProps) {
  const cubes = useSpin(true, running ? 0.9 : 0.2, "y");
  const belt = useRef<THREE.Group>(null);
  const travel = useRef(0);
  useFrame((_, delta) => {
    if (running) travel.current += Math.min(delta, 0.1) * 0.35;
    belt.current?.children.forEach((crate, i) => {
      crate.position.z = ((travel.current + i / 3) % 1) * 2.6;
    });
  });
  return (
    <group>
      <Box size={[5, 0.3, 4.2]} at={[0, 0.15, -0.6]} color="#CDBBA6" />
      <Box size={[4.6, 2.1, 3.4]} at={[0, 1.3, -0.8]} color={CREAM} />
      {[-1.53, 0, 1.53].map((x) => (
        <mesh key={x} position={[x, 2.35, -0.8]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.77, 0.77, 3.6, 14, 1, false, Math.PI / 2, Math.PI]} />
          <meshStandardMaterial color={base} flatShading roughness={0.75} side={THREE.DoubleSide} />
        </mesh>
      ))}
      <Box size={[4.8, 0.25, 3.6]} at={[0, 2.35, -0.8]} color={deep} />
      <Box size={[2, 1.5, 0.12]} at={[-0.9, 1.05, 0.93]} color={DARK} />
      <Box size={[2.3, 0.22, 0.24]} at={[-0.9, 1.9, 0.96]} color={base} />
      <Box size={[0.9, 0.75, 0.1]} at={[1.35, 1.4, 0.93]} color={GLOW} glow={running ? 0.9 : 0.35} />
      <Box size={[1.3, 0.35, 2.7]} at={[-0.9, 0.45, 2.1]} color={DARK} />
      <Box size={[1.5, 0.12, 2.7]} at={[-0.9, 0.3, 2.1]} color="#F97316" />
      <group ref={belt} position={[-0.9, 0.95, 0.8]}>
        {[base, "#F97316", CREAM].map((color, i) => (
          <mesh key={i} castShadow>
            <boxGeometry args={[0.62, 0.62, 0.62]} />
            <Mat color={color} />
          </mesh>
        ))}
      </group>
      {/* Chồng khối lập phương trên mái */}
      <mesh position={[0, 3.45, -0.8]} castShadow>
        <cylinderGeometry args={[0.9, 1.05, 0.7, 6]} />
        <Mat color={deep} />
      </mesh>
      <group ref={cubes} position={[0, 4.65, -0.8]}>
        <group rotation={[Math.atan(Math.SQRT1_2), 0, Math.PI / 4]}>
          <Box size={[1.15, 1.15, 1.15]} at={[0, 0, 0]} color={CREAM} />
          <Box size={[1.22, 0.16, 1.22]} at={[0, 0.5, 0]} color={base} />
          <Box size={[0.16, 1.22, 1.22]} at={[0.5, 0, 0]} color="#F97316" />
          <Box size={[1.22, 1.22, 0.16]} at={[0, 0, 0.5]} color={deep} />
        </group>
      </group>
      <Smoke at={[1.7, 3.2, -1.9]} active={running} />
    </group>
  );
}

const COTTAGE_WALL: [number, number][] = [[-1.7, 0], [1.7, 0], [1.7, 1.7], [0, 3.6], [-1.7, 1.7]];
const COTTAGE_ROOF: [number, number][] = [[-2.15, 1.35], [0, 3.75], [2.15, 1.35], [2.15, 1.7], [0, 4.1], [-2.15, 1.7]];

/** Claude Desktop: căn nhà nhỏ ấm đèn, trên nóc có chong chóng hình tia nắng. */
export function Cottage({ base, deep, running }: PartProps) {
  const rays = useSpin(true, running ? 1.4 : 0.25, "z");
  return (
    <group rotation={[0, 0.35, 0]}>
      <Box size={[4, 0.3, 4]} at={[0, 0.15, 0]} color="#CDBBA6" />
      <group position={[0, 0.3, 0]}>
        <Prism points={COTTAGE_WALL} depth={3.2} color={CREAM} />
        <Prism points={COTTAGE_ROOF} depth={3.8} color={base} />
        <mesh position={[0, 2.35, 1.62]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.45, 0.45, 0.08, 20]} />
          <Mat color={GLOW} glow={running ? 0.9 : 0.45} />
        </mesh>
        <mesh position={[0, 2.35, 1.66]}>
          <torusGeometry args={[0.47, 0.08, 6, 20]} />
          <Mat color={TRIM} />
        </mesh>
        <Box size={[0.8, 1.35, 0.1]} at={[-0.75, 0.68, 1.63]} color={WOOD} />
        <Box size={[1, 0.12, 0.3]} at={[-0.75, 1.42, 1.7]} color={deep} />
        <Box size={[0.95, 0.85, 0.1]} at={[0.65, 0.95, 1.62]} color={TRIM} />
        <Box size={[0.75, 0.65, 0.1]} at={[0.65, 0.95, 1.65]} color={GLOW} glow={running ? 0.9 : 0.45} />
        <Box size={[1.05, 0.25, 0.35]} at={[0.65, 0.4, 1.78]} color={deep} />
        {[0.35, 0.65, 0.95].map((x) => (
          <mesh key={x} position={[x, 0.6, 1.8]} castShadow>
            <icosahedronGeometry args={[0.17, 0]} />
            <Mat color="#7E9C54" />
          </mesh>
        ))}
        {[-0.9, 0.9].map((z) => (
          <Box key={z} size={[0.1, 0.7, 0.7]} at={[1.7, 0.95, z]} color={GLOW} glow={running ? 0.9 : 0.45} />
        ))}
        <Box size={[0.55, 1.5, 0.55]} at={[-1, 3.2, -0.9]} color={deep} />
        <Box size={[0.7, 0.16, 0.7]} at={[-1, 3.98, -0.9]} color={TRIM} />
        <Smoke at={[-1, 4.2, -0.9]} active={running} />
        <Box size={[0.1, 0.9, 0.1]} at={[0, 4.3, 0.9]} color={DARK} />
        <group ref={rays} position={[0, 4.95, 0.95]}>
          {Array.from({ length: 5 }, (_, i) => (
            <mesh key={i} rotation={[0, 0, (i * Math.PI) / 5]} castShadow>
              <boxGeometry args={[1.45, 0.13, 0.1]} />
              <Mat color={deep} />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
}

/** CMD / Optimizer: nhà hình máy tính cũ, màn hình có dấu nhắc lệnh nhấp nháy. */
export function Terminal({ base, deep, running }: PartProps) {
  const cursor = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (cursor.current) cursor.current.visible = clock.elapsedTime % 1 < 0.6;
  });
  const glyph = <meshBasicMaterial color="#FFC46B" toneMapped={false} />;
  return (
    <group rotation={[0, 0.5, 0]}>
      <Box size={[4.6, 0.35, 3.8]} at={[0, 0.18, 0]} color="#CDBBA6" />
      <Box size={[3.4, 0.4, 2.6]} at={[0, 0.55, -0.1]} color={deep} />
      <Box size={[3.9, 2.9, 2.3]} at={[0, 2.2, -0.1]} color={base} />
      <Box size={[3, 2.2, 1]} at={[0, 2.2, -1.6]} color={deep} />
      <Box size={[3.4, 2.35, 0.2]} at={[0, 2.3, 1.08]} color={CREAM} />
      <Box size={[2.9, 1.85, 0.1]} at={[0, 2.35, 1.17]} color="#2B1C17" />
      <group position={[-0.85, 2.45, 1.25]}>
        {[1, -1].map((side) => (
          <mesh key={side} position={[0, side * 0.19, 0]} rotation={[0, 0, side * -0.75]}>
            <planeGeometry args={[0.6, 0.15]} />
            {glyph}
          </mesh>
        ))}
        <mesh ref={cursor} position={[0.75, -0.36, 0]}>
          <planeGeometry args={[0.62, 0.14]} />
          {glyph}
        </mesh>
      </group>
      {[0, 1, 2].map((i) => (
        <Box
          key={i}
          size={[0.16, 0.16, 0.08]}
          at={[0.9 + i * 0.28, 0.92, 1.1]}
          color={i === 0 && running ? "#FFD27A" : TRIM}
          glow={i === 0 && running ? 1 : 0}
        />
      ))}
      {/* Tủ máy chủ bên cạnh */}
      <Box size={[0.95, 2.2, 1.5]} at={[2.6, 1.45, -0.4]} color={DARK} />
      {[0.8, 1.25, 1.7, 2.15].map((y, i) => (
        <Box key={y} size={[0.7, 0.13, 0.06]} at={[2.6, y, 0.38]} color={i % 2 ? "#F97316" : GLOW} glow={running ? 0.9 : 0.3} />
      ))}
      <mesh position={[-1.2, 4.35, -0.3]} castShadow>
        <cylinderGeometry args={[0.05, 0.05, 1.5, 6]} />
        <Mat color={DARK} />
      </mesh>
      <mesh position={[-1.2, 5.1, -0.3]}>
        <sphereGeometry args={[0.16, 10, 8]} />
        <Mat color="#F97316" glow={running ? 1 : 0.3} />
      </mesh>
      <mesh position={[0.8, 3.95, -0.3]} rotation={[-0.7, 0.4, 0]} castShadow>
        <coneGeometry args={[0.75, 0.4, 14, 1, true]} />
        <meshStandardMaterial color={CREAM} side={THREE.DoubleSide} flatShading />
      </mesh>
    </group>
  );
}
