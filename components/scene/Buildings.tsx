"use client";

import * as THREE from "three";
import { ACCENTS } from "@/data/farms";
import type { Accent, BuildingType } from "@/types/farm";
import { Assembly, Cottage, Terminal } from "./ToolBuildings";
import { Studio, type StudioScreen } from "./Studio";
import { Box, CREAM, DARK, LEAF, Mat, Prism, Smoke, TRIM, useSpin, WOOD, type PartProps } from "./parts";

function Tank({ r, h, x, z, base, deep }: { r: number; h: number; x: number; z: number; base: string; deep: string }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[r, r, h, 16]} />
        <Mat color={CREAM} />
      </mesh>
      {[0.18, 0.5, 0.82].map((k) => (
        <mesh key={k} position={[0, h * k, 0]} castShadow>
          <cylinderGeometry args={[r + 0.06, r + 0.06, 0.2, 16]} />
          <Mat color={base} />
        </mesh>
      ))}
      <mesh position={[0, h + r * 0.45, 0]} castShadow>
        <coneGeometry args={[r + 0.18, r * 0.9, 16]} />
        <Mat color={base} />
      </mesh>
      <mesh position={[0, h + r * 0.95, 0]} castShadow>
        <sphereGeometry args={[0.16, 8, 6]} />
        <Mat color={deep} />
      </mesh>
    </group>
  );
}

function Silo({ base, deep, running }: PartProps) {
  return (
    <group>
      <Tank r={1.25} h={4} x={-0.6} z={-0.5} base={base} deep={deep} />
      <Tank r={0.9} h={2.7} x={1.4} z={0.5} base={base} deep={deep} />
      <Box size={[1.3, 1.1, 1.1]} at={[-0.5, 0.55, 1.4]} color={deep} />
      <Box size={[1.5, 0.15, 1.3]} at={[-0.5, 1.17, 1.4]} color={TRIM} />
      <Box size={[0.4, 0.7, 0.05]} at={[-0.5, 0.35, 1.97]} color={CREAM} glow={running ? 0.5 : 0} />
    </group>
  );
}

const BARN_WALL: [number, number][] = [
  [-1.7, 0], [1.7, 0], [1.7, 1.7], [1.1, 2.7], [0, 3.3], [-1.1, 2.7], [-1.7, 1.7],
];
const BARN_ROOF: [number, number][] = [
  [-2, 1.5], [-1.78, 1.45], [-1.1, 2.7], [0, 3.3], [1.1, 2.7], [1.78, 1.45], [2, 1.5],
  [1.28, 2.95], [0, 3.62], [-1.28, 2.95],
];

function Barn({ base, deep, running }: PartProps) {
  return (
    <group>
      <Prism points={BARN_WALL} depth={3.8} color={base} />
      <Prism points={BARN_ROOF} depth={4.3} color={deep} />
      <Box size={[1.7, 1.6, 0.08]} at={[0, 0.8, 1.93]} color={TRIM} />
      <Box size={[1.45, 1.4, 0.08]} at={[0, 0.72, 1.97]} color={base} />
      {[0.77, -0.77].map((tilt) => (
        <mesh key={tilt} position={[0, 0.74, 2.03]} rotation={[0, 0, tilt]}>
          <boxGeometry args={[1.9, 0.13, 0.05]} />
          <Mat color={TRIM} />
        </mesh>
      ))}
      <Box size={[0.75, 0.65, 0.08]} at={[0, 2.3, 1.93]} color={TRIM} />
      <Box size={[0.5, 0.42, 0.08]} at={[0, 2.3, 1.97]} color={running ? "#FDBA74" : DARK} glow={running ? 0.6 : 0} />
      {[-0.9, 0.9].map((z) => (
        <Box key={z} size={[0.06, 0.7, 0.8]} at={[1.72, 0.95, z]} color={TRIM} />
      ))}
      <Box size={[0.9, 0.6, 0.6]} at={[2.4, 0.3, 1.5]} color="#E9B75B" />
      <Box size={[0.8, 0.5, 0.6]} at={[2.4, 0.25, 0.7]} color="#DDA748" />
    </group>
  );
}

const SAW: [number, number][] = [[-0.7, 0], [0.7, 0], [-0.7, 1]];

function Factory({ base, deep, running }: PartProps) {
  const gear = useSpin(running, 1.2, "z");
  return (
    <group>
      <Box size={[4.2, 2, 2.8]} at={[0, 1, 0]} color={CREAM} />
      <Box size={[4.3, 0.35, 2.9]} at={[0, 0.18, 0]} color={deep} />
      {[-1.4, 0, 1.4].map((x) => (
        <Prism key={x} points={SAW} depth={2.8} color={base} at={[x, 2, 0]} />
      ))}
      {[-1.45, 0.05].map((x) => (
        <group key={x} position={[x, 0, -1.7]}>
          <mesh position={[0, 2.1, 0]} castShadow>
            <cylinderGeometry args={[0.3, 0.42, 4.2, 10]} />
            <Mat color={base} />
          </mesh>
          <mesh position={[0, 4.1, 0]} castShadow>
            <cylinderGeometry args={[0.38, 0.38, 0.3, 10]} />
            <Mat color={TRIM} />
          </mesh>
          <Smoke at={[0, 4.4, 0]} active={running} />
        </group>
      ))}
      <group ref={gear} position={[1.1, 1.15, 1.5]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.5, 0.5, 0.16, 16]} />
          <Mat color={deep} />
        </mesh>
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} rotation={[0, 0, (i * Math.PI) / 4]}>
            <boxGeometry args={[1.35, 0.22, 0.14]} />
            <Mat color={deep} />
          </mesh>
        ))}
        <mesh position={[0, 0, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.18, 0.18, 0.1, 10]} />
          <Mat color={CREAM} />
        </mesh>
      </group>
      {[-1.4, -0.5].map((x) => (
        <Box key={x} size={[0.6, 0.6, 0.08]} at={[x, 1.2, 1.42]} color={running ? "#FDBA74" : DARK} glow={running ? 0.6 : 0} />
      ))}
    </group>
  );
}

function Greenhouse({ base, deep, running }: PartProps) {
  return (
    <group>
      <Box size={[3.6, 0.5, 4.2]} at={[0, 0.25, 0]} color={base} />
      <Box size={[3.2, 0.12, 3.8]} at={[0, 0.52, 0]} color={WOOD} />
      {[-1, 0, 1].map((x) =>
        [-1.4, -0.5, 0.4, 1.3].map((z, i) => (
          <mesh key={`${x}${z}`} position={[x, 0.95, z]} castShadow>
            <icosahedronGeometry args={[0.38 + ((i + x + 1) % 2) * 0.1, 0]} />
            <Mat color={i % 2 ? LEAF : "#87A85F"} glow={running ? 0.15 : 0} />
          </mesh>
        )),
      )}
      <mesh position={[0, 0.5, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[1.7, 1.7, 4, 20, 1, false, Math.PI / 2, Math.PI]} />
        <meshStandardMaterial
          color="#FFE8D1"
          transparent
          opacity={0.32}
          roughness={0.15}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      {[-2, -0.67, 0.67, 2].map((z) => (
        <mesh key={z} position={[0, 0.5, z]} castShadow>
          <torusGeometry args={[1.72, 0.09, 6, 20, Math.PI]} />
          <Mat color={base} />
        </mesh>
      ))}
      <Box size={[0.16, 0.16, 4.2]} at={[0, 2.24, 0]} color={deep} />
      <Box size={[0.85, 1.3, 0.1]} at={[0, 0.95, 2.05]} color={deep} />
      <Box size={[0.6, 0.75, 0.1]} at={[0, 1.1, 2.09]} color={CREAM} glow={running ? 0.5 : 0} />
    </group>
  );
}

function Hub({ base, deep, running }: PartProps) {
  const ring = useSpin(running, 0.9, "y");
  return (
    <group>
      <mesh position={[0, 0.7, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[2, 2.2, 1.4, 6]} />
        <Mat color={CREAM} />
      </mesh>
      <mesh position={[0, 1.5, 0]} castShadow>
        <cylinderGeometry args={[2.2, 2.2, 0.25, 6]} />
        <Mat color={base} />
      </mesh>
      <mesh position={[0, 2.3, 0]} castShadow>
        <cylinderGeometry args={[0.9, 1.3, 1.5, 6]} />
        <Mat color={deep} />
      </mesh>
      <mesh position={[0, 4, 0]} castShadow>
        <octahedronGeometry args={[0.7, 0]} />
        <Mat color={base} glow={running ? 0.7 : 0.15} />
      </mesh>
      <group ref={ring} position={[0, 4, 0]}>
        <mesh rotation={[Math.PI / 2.4, 0, 0]} castShadow>
          <torusGeometry args={[1.25, 0.09, 6, 28]} />
          <Mat color={base} />
        </mesh>
      </group>
    </group>
  );
}

const PARTS: Record<Exclude<BuildingType, "studio">, (props: PartProps) => JSX.Element> = {
  assembly: Assembly,
  cottage: Cottage,
  terminal: Terminal,
  silo: Silo,
  barn: Barn,
  factory: Factory,
  greenhouse: Greenhouse,
  hub: Hub,
};

/** Độ cao đặt nhãn, vừa qua đỉnh từng công trình. */
export const LABEL_HEIGHT: Record<BuildingType, number> = {
  studio: 13,
  assembly: 7.5,
  cottage: 7.5,
  terminal: 7,
  silo: 6.1,
  barn: 4.7,
  factory: 6.2,
  greenhouse: 3.6,
  hub: 6,
};

export function Building({
  type,
  accent,
  running,
  screen,
}: {
  type: BuildingType;
  accent: Accent;
  running: boolean;
  /** Chỉ Blender Hub dùng: nội dung màn hình phía trước. */
  screen?: StudioScreen;
}) {
  const { base, deep } = ACCENTS[accent];
  if (type === "studio") return <Studio base={base} deep={deep} running={running} screen={screen} />;
  const Part = PARTS[type];
  return <Part base={base} deep={deep} running={running} />;
}
