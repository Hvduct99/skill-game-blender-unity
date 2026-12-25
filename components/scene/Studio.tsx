"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Box, CREAM, DARK, Mat, Smoke, TRIM, useSpin, type PartProps } from "./parts";

export interface StudioScreen {
  previewUrl: string | null;
  /** 0 tới 100 khi đang render, null khi rảnh. */
  percent: number | null;
}

const SIDES = 12;
const GLOW = "#FFB454";
const SCREEN_W = 4.7;
const SCREEN_H = (SCREEN_W * 9) / 16;

/** Nạp ảnh không qua Suspense, để cả cảnh không biến mất trong lúc chờ. */
function usePreview(url: string | null) {
  const [texture, setTexture] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    if (!url) return;
    let current = true;
    let loaded: THREE.Texture | undefined;
    new THREE.TextureLoader().load(url, (t) => {
      if (!current) return t.dispose();
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      loaded = t;
      setTexture(t);
    });
    return () => {
      current = false;
      loaded?.dispose();
      setTexture(null);
    };
  }, [url]);
  return texture;
}

function RenderScreen({ screen, deep, base }: { screen?: StudioScreen; deep: string; base: string }) {
  const texture = usePreview(screen?.previewUrl ?? null);
  const percent = screen?.percent ?? null;
  return (
    <group position={[0, 2.35, 4.75]} rotation={[-0.1, 0, 0]}>
      <Box size={[SCREEN_W + 0.5, SCREEN_H + 0.5, 0.3]} at={[0, 0, 0]} color={deep} />
      <Box size={[SCREEN_W + 0.7, 0.22, 0.5]} at={[0, SCREEN_H / 2 + 0.32, 0.05]} color={base} />
      <mesh position={[0, 0, 0.17]}>
        <planeGeometry args={[SCREEN_W, SCREEN_H]} />
        {texture ? (
          <meshBasicMaterial key="photo" map={texture} toneMapped={false} />
        ) : (
          <meshBasicMaterial key="blank" color="#2B1C17" toneMapped={false} />
        )}
      </mesh>
      {!texture && percent === null && (
        // Biểu tượng khẩu độ khi chưa có ảnh nào.
        <group position={[0, 0, 0.2]}>
          <mesh>
            <ringGeometry args={[0.55, 0.72, 6]} />
            <meshBasicMaterial color={GLOW} toneMapped={false} />
          </mesh>
          {Array.from({ length: 6 }, (_, i) => (
            <mesh key={i} rotation={[0, 0, (i * Math.PI) / 3]}>
              <planeGeometry args={[0.07, 1.05]} />
              <meshBasicMaterial color={GLOW} toneMapped={false} />
            </mesh>
          ))}
        </group>
      )}
      {percent !== null && (
        <group position={[-SCREEN_W / 2, -SCREEN_H / 2 + 0.14, 0.21]}>
          <mesh position={[SCREEN_W / 2, 0, 0]}>
            <planeGeometry args={[SCREEN_W, 0.28]} />
            <meshBasicMaterial color="#1C1210" toneMapped={false} />
          </mesh>
          <mesh position={[(SCREEN_W * percent) / 200, 0, 0.01]} scale={[Math.max(percent / 100, 0.001), 1, 1]}>
            <planeGeometry args={[SCREEN_W, 0.28]} />
            <meshBasicMaterial color="#FF7A1A" toneMapped={false} />
          </mesh>
        </group>
      )}
      {[-1.7, 1.7].map((x) => (
        <Box key={x} size={[0.3, 1, 0.3]} at={[x, -SCREEN_H / 2 - 0.65, -0.05]} color={DARK} />
      ))}
    </group>
  );
}

function Aperture({ running, base, deep }: Omit<PartProps, never>) {
  const blades = useSpin(true, running ? 1.6 : 0.25, "z");
  return (
    <group position={[0, 5.35, 2.72]}>
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[1.12, 1.2, 0.35, 24]} />
        <Mat color={deep} />
      </mesh>
      <mesh position={[0, 0, 0.19]}>
        <circleGeometry args={[0.95, 24]} />
        <meshBasicMaterial color={GLOW} toneMapped={false} />
      </mesh>
      <group ref={blades} position={[0, 0, 0.22]}>
        {Array.from({ length: 8 }, (_, i) => (
          <group key={i} rotation={[0, 0, (i * Math.PI) / 4]}>
            <mesh position={[0.36, 0.52, i * 0.004]} rotation={[0, 0, -0.5]}>
              <boxGeometry args={[0.95, 0.34, 0.04]} />
              <Mat color={i % 2 ? base : deep} />
            </mesh>
          </group>
        ))}
      </group>
      <mesh position={[0, 0, 0.25]} castShadow>
        <torusGeometry args={[1.05, 0.13, 8, 28]} />
        <Mat color={TRIM} />
      </mesh>
    </group>
  );
}

function Skylight({ running, base }: { running: boolean; base: string }) {
  const core = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    if (!core.current) return;
    const pulse = running ? 0.75 + Math.sin(clock.elapsedTime * 4) * 0.25 : 0.6;
    core.current.opacity = pulse;
  });
  return (
    <group position={[0, 6.15, 0]}>
      <mesh>
        <sphereGeometry args={[1.75, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshBasicMaterial ref={core} color="#FFA63D" transparent toneMapped={false} />
      </mesh>
      <mesh>
        <sphereGeometry args={[2.35, SIDES, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial
          color="#FFD9A0"
          emissive="#FF9A2E"
          emissiveIntensity={0.35}
          transparent
          opacity={0.45}
          roughness={0.1}
          flatShading
          depthWrite={false}
        />
      </mesh>
      {Array.from({ length: SIDES / 2 }, (_, i) => (
        <mesh key={i} rotation={[0, (i * Math.PI * 2) / SIDES, 0]} castShadow>
          <torusGeometry args={[2.37, 0.07, 5, 24, Math.PI]} />
          <Mat color={base} />
        </mesh>
      ))}
      <mesh position={[0, 1.15, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[2.07, 0.06, 5, 32]} />
        <Mat color={base} />
      </mesh>
    </group>
  );
}

/** Blender Hub: xưởng render ở giữa đảo. Mặt trước quay về phía máy ảnh. */
export function Studio({ base, deep, running, screen }: PartProps & { screen?: StudioScreen }) {
  const turbine = useSpin(true, running ? 5 : 0.7, "y");
  return (
    <group rotation={[0, Math.PI / 4, 0]} scale={1.14}>
      <mesh position={[0, 0.25, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[4.75, 5, 0.5, 24]} />
        <Mat color="#CDBBA6" />
      </mesh>

      {/* Thân dưới, cửa sổ sáng vòng quanh */}
      <mesh position={[0, 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[3.9, 3.9, 3, SIDES]} />
        <Mat color={CREAM} />
      </mesh>
      {[0.68, 3.4].map((y) => (
        <mesh key={y} position={[0, y, 0]} castShadow>
          <cylinderGeometry args={[4.02, 4.02, 0.36, SIDES]} />
          <Mat color={deep} />
        </mesh>
      ))}
      {Array.from({ length: SIDES }, (_, i) => {
        const angle = ((i + 0.5) * Math.PI * 2) / SIDES;
        return (
          <group key={i} rotation={[0, angle, 0]}>
            <Box size={[1.05, 1.5, 0.12]} at={[0, 2.05, 3.76]} color={TRIM} />
            <Box size={[0.8, 1.25, 0.12]} at={[0, 2.05, 3.8]} color={GLOW} glow={running ? 0.9 : 0.45} />
            <Box size={[0.08, 1.25, 0.14]} at={[0, 2.05, 3.82]} color={TRIM} />
          </group>
        );
      })}

      {/* Mái đỏ có gân */}
      <mesh position={[0, 4.1, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[2.9, 4.35, 1.1, SIDES]} />
        <Mat color={base} />
      </mesh>
      {Array.from({ length: SIDES }, (_, i) => (
        <group key={i} rotation={[0, (i * Math.PI * 2) / SIDES, 0]}>
          <mesh position={[0, 4.16, 3.62]} rotation={[0.65, 0, 0]} castShadow>
            <boxGeometry args={[0.16, 0.14, 1.85]} />
            <Mat color={deep} />
          </mesh>
        </group>
      ))}

      {/* Tầng trên với khẩu độ xoay */}
      <mesh position={[0, 5.3, 0]} castShadow>
        <cylinderGeometry args={[2.6, 2.75, 1.4, SIDES]} />
        <Mat color={CREAM} />
      </mesh>
      <mesh position={[0, 6.05, 0]} castShadow>
        <cylinderGeometry args={[2.75, 2.75, 0.24, SIDES]} />
        <Mat color="#F97316" />
      </mesh>
      <Aperture running={running} base={base} deep={deep} />
      <Skylight running={running} base={base} />

      {/* Tua-bin trên đỉnh */}
      <mesh position={[0, 8.85, 0]} castShadow>
        <cylinderGeometry args={[0.14, 0.22, 0.9, 8]} />
        <Mat color={DARK} />
      </mesh>
      <group ref={turbine} position={[0, 9.3, 0]}>
        <mesh castShadow>
          <sphereGeometry args={[0.34, 12, 8]} />
          <Mat color={deep} />
        </mesh>
        {[0, 1, 2, 3].map((i) => (
          <group key={i} rotation={[0, (i * Math.PI) / 2, 0]}>
            <mesh position={[1.15, 0, 0]} rotation={[0.45, 0, 0]} castShadow>
              <boxGeometry args={[1.9, 0.07, 0.5]} />
              <Mat color="#F97316" />
            </mesh>
          </group>
        ))}
      </group>

      {/* Bồn chứa và ống khói phía sau */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 3.9, 0.5, -1.5]}>
          <mesh position={[0, 1.2, 0]} castShadow>
            <cylinderGeometry args={[0.75, 0.75, 2.4, 14]} />
            <Mat color="#F97316" />
          </mesh>
          <mesh position={[0, 2.4, 0]} castShadow>
            <sphereGeometry args={[0.75, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <Mat color={TRIM} />
          </mesh>
        </group>
      ))}
      <mesh position={[-2.3, 4.6, -2.2]} castShadow>
        <cylinderGeometry args={[0.32, 0.4, 3.2, 10]} />
        <Mat color={deep} />
      </mesh>
      <Smoke at={[-2.3, 6.4, -2.2]} active={running} />

      <RenderScreen screen={screen} base={base} deep={deep} />
    </group>
  );
}
