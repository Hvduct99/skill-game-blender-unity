"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { ACCENTS } from "@/data/farms";
import { PIPE_HEIGHT, pipeCurve } from "@/lib/curves";
import type { Farm, FarmStatus } from "@/types/farm";

const PARTICLES = 7;
const SPEED: Record<FarmStatus, number> = { idle: 0.45, completed: 0.8, running: 1.6 };
const UP = new THREE.Vector3(0, 1, 0);

function Collar({ at, color }: { at: THREE.Vector3; color: string }) {
  return (
    <group position={[at.x, 0, at.z]}>
      <mesh position={[0, PIPE_HEIGHT / 2 + 0.1, 0]} castShadow>
        <boxGeometry args={[0.85, PIPE_HEIGHT + 0.55, 0.85]} />
        <meshStandardMaterial color={color} roughness={0.7} flatShading />
      </mesh>
    </group>
  );
}

interface Props {
  from: Farm;
  to: Farm;
  farms: Farm[];
  flowing: boolean;
}

export function Pipe({ from, to, farms, flowing }: Props) {
  const particles = useRef<THREE.Group>(null);
  const phase = useRef(0);
  const grown = useRef(0);
  const { base, deep } = ACCENTS[from.accent];

  // Ống chỉ đổi hình khi có farm mới hoặc farm đổi chỗ, không phải khi đổi trạng thái.
  const layoutKey = farms.map((f) => f.slot.join()).join("|");
  const { curve, length, tube, arrow } = useMemo(() => {
    const c = pipeCurve(from, to, farms);
    const len = c.getLength();
    const mid = c.getPointAt(0.55);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(UP, c.getTangentAt(0.55));
    return {
      curve: c,
      length: len,
      tube: new THREE.TubeGeometry(c, 72, 0.3, 12),
      arrow: { mid, quaternion },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey, from.id, to.id]);

  useEffect(() => () => tube.dispose(), [tube]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1);
    grown.current = Math.min(1, grown.current + delta / 1.2);
    // Ống mọc dần từ farm nguồn sang farm đích.
    const total = tube.index?.count ?? 0;
    tube.setDrawRange(0, Math.floor((total * grown.current) / 72) * 72);

    if (flowing) phase.current += (delta * SPEED[from.status] * 2.4) / length;
    particles.current?.children.forEach((dot, i) => {
      const t = (phase.current + i / PARTICLES) % 1;
      dot.visible = t < grown.current;
      curve.getPointAt(t, dot.position);
      // Nhịp sáng: hạt phồng lên rồi xẹp xuống khi chạy dọc ống.
      dot.scale.setScalar(0.85 + 0.3 * Math.sin(t * Math.PI * 6 + i));
    });
  });

  return (
    <group>
      <mesh geometry={tube} renderOrder={1}>
        <meshStandardMaterial
          color={base}
          emissive={base}
          emissiveIntensity={flowing ? 0.55 : 0.1}
          transparent
          opacity={0.5}
          depthWrite={false}
        />
      </mesh>
      <group ref={particles}>
        {Array.from({ length: PARTICLES }, (_, i) => (
          <mesh key={i}>
            <sphereGeometry args={[0.24, 12, 10]} />
            <meshBasicMaterial color={flowing ? "#FFE9B8" : "#F3D3B0"} toneMapped={false} />
            <mesh scale={1.75}>
              <sphereGeometry args={[0.24, 12, 10]} />
              <meshBasicMaterial
                color="#FF8A1F"
                transparent
                opacity={flowing ? 0.35 : 0.1}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          </mesh>
        ))}
      </group>
      <mesh position={arrow.mid} quaternion={arrow.quaternion} castShadow>
        <coneGeometry args={[0.55, 0.95, 12]} />
        <meshStandardMaterial color={deep} roughness={0.6} flatShading />
      </mesh>
      <Collar at={curve.getPointAt(0)} color={deep} />
      <Collar at={curve.getPointAt(1)} color={deep} />
    </group>
  );
}
