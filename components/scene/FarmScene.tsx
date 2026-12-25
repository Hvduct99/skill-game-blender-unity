"use client";

import { Canvas } from "@react-three/fiber";
import { useMemo } from "react";
import { BLENDER_HUB_ID } from "@/data/farms";
import { getBounds } from "@/lib/layout";
import type { Farm, FarmLink } from "@/types/farm";
import { CameraRig, FOV, type FocusRequest, type Insets } from "./CameraRig";
import { FarmNode } from "./FarmNode";
import { Environment } from "./Environment";
import { Pipe } from "./Pipe";
import type { StudioScreen } from "./Studio";

interface Props {
  farms: Farm[];
  links: FarmLink[];
  hubScreen: StudioScreen;
  selectedId: string | null;
  focus: FocusRequest | null;
  resetKey: number;
  insets: Insets;
  autoRotate: boolean;
  flowing: boolean;
  reducedMotion: boolean;
  onSelect: (id: string) => void;
  onClickEmpty: () => void;
}

export default function FarmScene({
  farms,
  links,
  hubScreen,
  selectedId,
  focus,
  resetKey,
  insets,
  autoRotate,
  flowing,
  reducedMotion,
  onSelect,
  onClickEmpty,
}: Props) {
  const bounds = useMemo(() => getBounds(farms), [farms]);
  // Đèn luôn chiếu vào gốc toạ độ, nên khung bóng phải phủ tới mép xa nhất tính từ gốc.
  const shadowReach =
    Math.max(bounds.halfX + Math.abs(bounds.cx), bounds.halfZ + Math.abs(bounds.cz)) * 1.3;

  return (
    <Canvas
      shadows="soft"
      flat // không tone mapping, để đỏ và cam lên đúng mã màu
      dpr={[1, 2]}
      camera={{ fov: FOV, near: 1, far: 800, position: [40, 37, 40] }}
      onPointerMissed={onClickEmpty}
      fallback={<p className="p-6">Trình duyệt này không hỗ trợ WebGL nên không vẽ được cảnh 3D.</p>}
    >
      <ambientLight intensity={0.8} color="#FFF4E6" />
      <hemisphereLight args={["#FFFFFF", "#E8C9A4", 1]} />
      <directionalLight
        // Khung bóng đổ phải dựng lại khi nông trại rộng ra.
        key={shadowReach}
        castShadow
        color="#FFF1DE"
        intensity={2}
        position={[24, 62, -14]}
        shadow-mapSize={[4096, 4096]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
      >
        <orthographicCamera
          attach="shadow-camera"
          args={[-shadowReach, shadowReach, shadowReach, -shadowReach, 1, 200]}
        />
      </directionalLight>

      <Environment bounds={bounds} farms={farms} links={links} moving={!reducedMotion} />
      {links.map((link) => {
        const from = farms.find((f) => f.id === link.from);
        const to = farms.find((f) => f.id === link.to);
        return from && to ? <Pipe key={link.id} from={from} to={to} farms={farms} flowing={flowing} /> : null;
      })}
      {farms.map((farm, i) => (
        <FarmNode
          key={farm.id}
          farm={farm}
          order={i}
          screen={farm.id === BLENDER_HUB_ID ? hubScreen : undefined}
          selected={farm.id === selectedId}
          reducedMotion={reducedMotion}
          onSelect={onSelect}
        />
      ))}
      <CameraRig
        bounds={bounds}
        insets={insets}
        focus={focus}
        resetKey={resetKey}
        autoRotate={autoRotate}
        reducedMotion={reducedMotion}
      />
    </Canvas>
  );
}
