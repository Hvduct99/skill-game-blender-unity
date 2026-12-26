"use client";

import { Html, useCursor } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { ArrowRight, Image as ImageIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { STATUS_DOT, StatusBadge } from "@/components/ui/StatusBadge";
import { ACCENTS } from "@/data/farms";
import { labelLayout } from "@/lib/labels";
import { padRadius, slotToWorld } from "@/lib/layout";
import type { Farm } from "@/types/farm";
import { Building, LABEL_HEIGHT } from "./Buildings";
import type { StudioScreen } from "./Studio";

const easeOutBack = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;

interface Props {
  farm: Farm;
  /** Thứ tự ưu tiên: nhãn có số nhỏ đứng yên, nhãn có số lớn phải tránh. */
  order: number;
  screen?: StudioScreen;
  selected: boolean;
  reducedMotion: boolean;
  onSelect: (id: string) => void;
}

export function FarmNode({ farm, order, screen, selected, reducedMotion, onSelect }: Props) {
  const [hovered, setHovered] = useState(false);
  const root = useRef<THREE.Group>(null);
  const building = useRef<THREE.Group>(null);
  const ring = useRef<THREE.MeshBasicMaterial>(null);
  const age = useRef(reducedMotion ? 1 : 0);
  const [x, z] = slotToWorld(farm.slot);
  const { base } = ACCENTS[farm.accent];
  const active = hovered || selected;
  const running = farm.status === "running";
  useCursor(hovered);
  const pad = padRadius(farm);

  const label = useRef<HTMLButtonElement>(null);
  const placeLabel = useCallback(
    (object: THREE.Object3D, camera: THREE.Camera, size: { width: number; height: number }) => {
      const p = new THREE.Vector3().setFromMatrixPosition(object.matrixWorld).project(camera);
      const x = ((p.x + 1) / 2) * size.width;
      const y = ((1 - p.y) / 2) * size.height;
      return labelLayout.place(farm.id, order, x, y, label.current?.offsetWidth ?? 0, label.current?.offsetHeight ?? 0);
    },
    [farm.id, order],
  );
  useEffect(() => () => labelLayout.remove(farm.id), [farm.id]);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    age.current = Math.min(1, age.current + delta / 0.7);
    root.current?.scale.setScalar(Math.max(0.001, easeOutBack(age.current)));
    // Trạm đang làm việc thì vòng sáng dưới chân nhấp nháy.
    if (ring.current) {
      ring.current.opacity = running && !reducedMotion ? 0.65 + 0.35 * Math.sin(clock.elapsedTime * 5) : 1;
    }
    if (building.current) {
      building.current.position.y = THREE.MathUtils.damp(
        building.current.position.y,
        hovered ? 0.55 : 0.2,
        10,
        delta,
      );
    }
  });

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    // Kéo xoay cảnh rồi thả chuột trên farm thì không tính là bấm.
    if (e.delta <= 5) onSelect(farm.id);
  };

  return (
    <group position={[x, 0, z]}>
      <group
        ref={root}
        onClick={handleClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <mesh position={[0, 0.1, 0]} receiveShadow>
          <cylinderGeometry args={[pad - 0.15, pad, 0.2, 48]} />
          <meshStandardMaterial color="#FBEBD0" />
        </mesh>
        <mesh position={[0, 0.215, 0]} rotation={[-Math.PI / 2, 0, 0]} visible={active || running}>
          <ringGeometry args={[pad - 0.55, pad - 0.15, 56]} />
          <meshBasicMaterial ref={ring} color={base} toneMapped={false} transparent />
        </mesh>
        <group ref={building} position={[0, 0.2, 0]}>
          <Building type={farm.building} accent={farm.accent} running={running} screen={screen} />
        </group>
      </group>

      <Html
        position={[0, LABEL_HEIGHT[farm.building], 0]}
        center
        calculatePosition={placeLabel}
        zIndexRange={hovered ? [19, 15] : [14, 1]}
      >
        <button
          ref={label}
          type="button"
          onClick={() => onSelect(farm.id)}
          onPointerEnter={() => setHovered(true)}
          onPointerLeave={() => setHovered(false)}
          onFocus={() => setHovered(true)}
          onBlur={() => setHovered(false)}
          className={`relative flex select-none flex-col items-center gap-1 whitespace-nowrap rounded-xl border bg-white/95 px-1.5 py-1 md:px-2.5 md:py-1.5 font-sans shadow-glass transition-colors ${
            active ? "border-red-500" : "border-white"
          }`}
        >
          <span className="flex items-center gap-1 text-[10px] font-bold leading-tight text-stone-900 md:text-xs">
            {/* Màn hình nhỏ: chỉ còn chấm màu, chọn farm mới hiện đủ trạng thái. */}
            {!active && <span className={`h-1.5 w-1.5 rounded-full md:hidden ${STATUS_DOT[farm.status]}`} />}
            {farm.name}
          </span>
          <span className={active ? "contents" : "hidden md:contents"}>
            <span className="flex items-center gap-1">
              <StatusBadge status={farm.status} />
              {screen && screen.percent !== null && (
                <span className="text-[11px] font-bold tabular-nums text-red-700">{screen.percent}%</span>
              )}
              {screen?.previewUrl && screen.percent === null && (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-semibold leading-4 text-white">
                  <ImageIcon className="h-3 w-3" /> Có ảnh
                </span>
              )}
            </span>
          </span>
          {hovered && !selected && (
            <span
              role="tooltip"
              className="pointer-events-none absolute left-1/2 top-full mt-1.5 flex w-max max-w-[17rem] -translate-x-1/2 items-center gap-1.5 whitespace-normal rounded-lg bg-stone-900 px-3 py-2 text-left text-xs font-medium leading-snug text-white"
            >
              <span>{farm.input}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-orange-400" aria-label="thành" />
              <span>{farm.output}</span>
            </span>
          )}
        </button>
      </Html>
    </group>
  );
}
