"use client";

import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, type ElementRef } from "react";
import * as THREE from "three";
import type { Bounds } from "@/lib/layout";

export const FOV = 28;
const HALF_TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const ISO = new THREE.Vector3(1, 0.92, 1).normalize();
const MOVE_SECONDS = 1.1;
/** Nhìn hơi thấp hơn mặt đất để cảnh nằm giữa khung hình. */
const OVERVIEW_Y = -1;

/** Phần màn hình bị bảng điều khiển che, tính bằng px. */
export interface Insets {
  left: number;
  right: number;
  bottom: number;
}

export interface FocusRequest {
  at: [number, number];
  /** Bán kính nền của farm, để lùi máy vừa đủ. */
  radius: number;
  /** Tăng lên mỗi lần yêu cầu, kể cả khi bấm lại cùng một farm. */
  key: number;
}

interface Move {
  t: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
}

interface Props {
  bounds: Bounds;
  insets: Insets;
  focus: FocusRequest | null;
  resetKey: number;
  autoRotate: boolean;
  reducedMotion: boolean;
}

export function CameraRig({ bounds, insets, focus, resetKey, autoRotate, reducedMotion }: Props) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const controls = useRef<ElementRef<typeof OrbitControls>>(null);
  const move = useRef<Move | null>(null);
  const placed = useRef(false);
  const shift = useRef(new THREE.Vector2());

  // Khoảng cách đủ để thấy một vùng rộng 2*halfW, cao 2*halfH trong phần màn hình còn trống.
  const distanceFor = (halfW: number, halfH: number, area: Insets) => {
    const freeW = Math.max(200, size.width - area.left - area.right) / size.height;
    const freeH = Math.max(200, size.height - area.bottom) / size.height;
    return Math.max(halfW / (HALF_TAN * freeW), halfH / (HALF_TAN * freeH));
  };

  const reach = (bounds.halfX + bounds.halfZ) / 2;
  const overview = distanceFor(reach * 1.3, reach * 0.84 + 3, { ...insets, right: 0 });

  const go = (toTarget: THREE.Vector3, toPos: THREE.Vector3, instant: boolean) => {
    const c = controls.current;
    if (!c) return;
    move.current = {
      t: instant ? 1 : 0,
      fromPos: camera.position.clone(),
      toPos,
      fromTarget: c.target.clone(),
      toTarget,
    };
  };

  useEffect(() => {
    const target = new THREE.Vector3(bounds.cx, OVERVIEW_Y, bounds.cz);
    go(target, target.clone().addScaledVector(ISO, overview), !placed.current || reducedMotion);
    placed.current = true;
    // Chỉ về toàn cảnh khi được yêu cầu hoặc khi đổi cỡ cửa sổ, không phải mỗi khi thêm farm.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey, size.width, size.height]);

  useEffect(() => {
    const c = controls.current;
    if (!focus || !c) return;
    const target = new THREE.Vector3(focus.at[0], focus.radius * 0.65, focus.at[1]);
    const offset = camera.position.clone().sub(c.target);
    const wanted = Math.min(overview * 0.8, distanceFor(focus.radius * 2.1, focus.radius * 1.9, insets));
    go(target, target.clone().add(offset.setLength(wanted)), reducedMotion);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.key]);

  useFrame((_, rawDelta) => {
    const c = controls.current;
    if (!c) return;
    const delta = Math.min(rawDelta, 0.05);

    const m = move.current;
    if (m) {
      m.t = Math.min(1, m.t + delta / MOVE_SECONDS);
      const k = m.t < 0.5 ? 4 * m.t ** 3 : 1 - (-2 * m.t + 2) ** 3 / 2;
      camera.position.lerpVectors(m.fromPos, m.toPos, k);
      c.target.lerpVectors(m.fromTarget, m.toTarget, k);
      camera.lookAt(c.target);
      if (m.t === 1) move.current = null;
    } else {
      // Giữ điểm nhìn trong nông trại để không bị lạc khi kéo.
      const x = THREE.MathUtils.clamp(c.target.x, bounds.cx - bounds.halfX, bounds.cx + bounds.halfX);
      const y = THREE.MathUtils.clamp(c.target.y, OVERVIEW_Y, 5);
      const z = THREE.MathUtils.clamp(c.target.z, bounds.cz - bounds.halfZ, bounds.cz + bounds.halfZ);
      camera.position.x += x - c.target.x;
      camera.position.y += y - c.target.y;
      camera.position.z += z - c.target.z;
      c.target.set(x, y, z);
    }

    // Dời khung hình để tâm cảnh nằm giữa phần không bị bảng che.
    const k = reducedMotion ? 1 : 1 - Math.exp(-7 * delta);
    shift.current.x += ((insets.right - insets.left) / 2 - shift.current.x) * k;
    shift.current.y += (insets.bottom / 2 - shift.current.y) * k;
    camera.setViewOffset(
      size.width,
      size.height,
      shift.current.x,
      shift.current.y,
      size.width,
      size.height,
    );
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={16}
      maxDistance={overview * 1.4}
      minPolarAngle={0.25}
      maxPolarAngle={1.35}
      autoRotate={autoRotate}
      autoRotateSpeed={0.5}
      onStart={() => {
        move.current = null;
      }}
    />
  );
}
