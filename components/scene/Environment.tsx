"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Bounds } from "@/lib/layout";
import { buildScenery, CORNER, type Item } from "@/lib/scatter";
import type { Farm, FarmLink } from "@/types/farm";

interface Part {
  geometry: THREE.BufferGeometry;
  color: string;
  glow?: number;
}

const at = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z);
const cone = (r: number, h: number, y: number) => at(new THREE.ConeGeometry(r, h, 7), 0, y, 0);
const blob = (r: number, x: number, y: number, z: number) => at(new THREE.IcosahedronGeometry(r, 1), x, y, z);
const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  at(new THREE.BoxGeometry(w, h, d), x, y, z);
const blade = (x: number, z: number, tilt: number) =>
  at(new THREE.ConeGeometry(0.06, 0.55, 3).rotateZ(tilt), x, 0.24, z);

const BARK = "#7A5540";
const WOOD = "#A9774C";

const PINE: Part[] = [
  { geometry: at(new THREE.CylinderGeometry(0.13, 0.2, 0.8, 6), 0, 0.4, 0), color: BARK },
  { geometry: cone(0.95, 1.4, 1.3), color: "#6E8450" },
  { geometry: cone(0.75, 1.25, 2.05), color: "#7E9459" },
  { geometry: cone(0.5, 1.05, 2.8), color: "#8FA566" },
];
const BROADLEAF: Part[] = [
  { geometry: at(new THREE.CylinderGeometry(0.14, 0.24, 1.3, 6), 0, 0.65, 0), color: BARK },
  { geometry: blob(0.95, 0, 1.95, 0), color: "#9AAE68" },
  { geometry: blob(0.68, 0.62, 1.6, 0.25), color: "#8CA25C" },
  { geometry: blob(0.62, -0.55, 1.7, -0.2), color: "#A9BB78" },
];
const BUSH: Part[] = [
  { geometry: blob(0.55, 0, 0.35, 0), color: "#8CA25C" },
  { geometry: blob(0.4, 0.45, 0.26, 0.15), color: "#9DB06C" },
];
const ROCK: Part[] = [
  { geometry: at(new THREE.DodecahedronGeometry(0.7, 0).scale(1, 0.7, 0.85), 0, 0.3, 0), color: "#B9ADA0" },
  { geometry: at(new THREE.DodecahedronGeometry(0.36, 0), 0.75, 0.14, 0.2), color: "#A89C8F" },
];
const TUFT: Part[] = [
  { geometry: blade(-0.12, 0, 0.35), color: "#93A85E" },
  { geometry: blade(0, 0.08, 0), color: "#A5B870" },
  { geometry: blade(0.13, -0.03, -0.35), color: "#93A85E" },
];
const FLOWER: Part[] = [
  { geometry: blade(0, 0, 0), color: "#93A85E" },
  { geometry: at(new THREE.IcosahedronGeometry(0.13, 0), 0, 0.55, 0), color: "#F2743A" },
  { geometry: at(new THREE.IcosahedronGeometry(0.1, 0), 0.24, 0.32, 0.1), color: "#FFF3DF" },
];
const STONE: Part[] = [
  { geometry: at(new THREE.CylinderGeometry(1, 1.08, 0.2, 7), 0, 0.06, 0), color: "#DCCFBD" },
];
const LANTERN: Part[] = [
  { geometry: at(new THREE.CylinderGeometry(0.07, 0.11, 1.5, 6), 0, 0.75, 0), color: "#5A4035" },
  { geometry: box(0.34, 0.42, 0.34, 0, 1.68, 0), color: "#FFC064", glow: 0.8 },
  { geometry: at(new THREE.ConeGeometry(0.36, 0.28, 4).rotateY(Math.PI / 4), 0, 2.02, 0), color: "#C2410C" },
];
const CRATE: Part[] = [
  { geometry: box(0.9, 0.9, 0.9, 0, 0.45, 0), color: "#C99A63" },
  { geometry: box(0.96, 0.12, 0.96, 0, 0.08, 0), color: WOOD },
  { geometry: box(0.96, 0.12, 0.96, 0, 0.84, 0), color: WOOD },
];
const FENCE: Part[] = [
  { geometry: box(0.18, 0.95, 0.18, -1.1, 0.47, 0), color: WOOD },
  { geometry: box(0.18, 0.95, 0.18, 1.1, 0.47, 0), color: WOOD },
  { geometry: box(2.4, 0.13, 0.09, 0, 0.72, 0), color: "#C08C5C" },
  { geometry: box(2.4, 0.13, 0.09, 0, 0.38, 0), color: "#C08C5C" },
];

/** Vẽ nhiều bản của một vật bằng instancing: mỗi phần chỉ tốn một lệnh vẽ. */
function Instances({ part, items }: { part: Part; items: Item[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    items.forEach((item, i) => {
      dummy.position.set(item.x, item.y ?? 0, item.z);
      dummy.rotation.set(0, item.r, 0);
      dummy.scale.setScalar(item.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [items]);
  return (
    <instancedMesh
      // Số bản sao cố định khi tạo, nên đổi số lượng là phải tạo lại.
      key={items.length}
      ref={ref}
      args={[part.geometry, undefined, items.length]}
      dispose={null}
      castShadow
      receiveShadow
      frustumCulled={false}
    >
      <meshStandardMaterial
        color={part.color}
        emissive={part.color}
        emissiveIntensity={part.glow ?? 0}
        roughness={0.85}
        flatShading
      />
    </instancedMesh>
  );
}

function Scatter({ parts, items }: { parts: Part[]; items: Item[] }) {
  if (!items.length) return null;
  return (
    <>
      {parts.map((part, i) => (
        <Instances key={i} part={part} items={items} />
      ))}
    </>
  );
}

/** Tấm bo góc, vát cạnh, mặt trên nằm đúng ở độ cao `top`. */
function slab(halfX: number, halfZ: number, corner: number, height: number, bevel: number, top: number) {
  const x = halfX - bevel;
  const y = halfZ - bevel;
  const r = Math.max(0.1, corner - bevel);
  const shape = new THREE.Shape();
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y).absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(x, y - r).absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  shape.lineTo(-x + r, y).absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(-x, -y + r).absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: height - bevel * 2,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 4,
    curveSegments: 14,
  });
  return geometry.rotateX(-Math.PI / 2).translate(0, top - height + bevel, 0);
}

function Island({ bounds }: { bounds: Bounds }) {
  const group = useRef<THREE.Group>(null);
  const shown = useRef({ ...bounds });
  const { halfX, halfZ } = bounds;

  const layers = useMemo(
    () => [
      { geometry: slab(halfX, halfZ, CORNER, 1, 0.42, 0), color: "#CBD69A" },
      { geometry: slab(halfX - 0.35, halfZ - 0.35, CORNER, 1.9, 0.4, -0.7), color: "#BF8B61" },
      { geometry: slab(halfX - 1.7, halfZ - 1.7, CORNER, 1.7, 0.75, -2.2), color: "#A07050" },
    ],
    [halfX, halfZ],
  );
  useEffect(() => () => layers.forEach((l) => l.geometry.dispose()), [layers]);

  // Đảo nở ra từ từ khi có farm mới ở rìa.
  useFrame((_, delta) => {
    const s = shown.current;
    const k = 1 - Math.exp(-5 * Math.min(delta, 0.1));
    s.cx += (bounds.cx - s.cx) * k;
    s.cz += (bounds.cz - s.cz) * k;
    s.halfX += (halfX - s.halfX) * k;
    s.halfZ += (halfZ - s.halfZ) * k;
    group.current?.position.set(s.cx, 0, s.cz);
    group.current?.scale.set(s.halfX / halfX, 1, s.halfZ / halfZ);
  });

  return (
    <group ref={group}>
      {layers.map(({ geometry, color }) => (
        <mesh key={color} geometry={geometry} receiveShadow>
          <meshStandardMaterial color={color} roughness={0.95} />
        </mesh>
      ))}
    </group>
  );
}

const PUFFS: [number, number, number, number][] = [
  [0, 0, 0, 1.5], [1.5, -0.2, 0.2, 1.1], [-1.5, -0.25, 0.1, 1.15], [0.6, 0.75, -0.2, 1], [2.5, -0.45, 0, 0.65],
];
/** [vị trí ngang ban đầu, lùi ra sau đảo, cao, cỡ, tốc độ] */
const CLOUDS: [number, number, number, number, number][] = [
  [-0.75, 9, 7, 1.2, 0.5], [0.05, 14, 10, 1.5, 0.35], [0.65, 8, 8.5, 1, 0.6], [-0.3, 11, 3, 0.9, 0.45],
];

/** Mây trôi ngang phía sau đảo, nên không che công trình ở góc nhìn mặc định. */
function Clouds({ bounds, moving }: { bounds: Bounds; moving: boolean }) {
  const group = useRef<THREE.Group>(null);
  const time = useRef(0);
  const span = bounds.halfX + bounds.halfZ + 8;
  useFrame((_, delta) => {
    if (moving) time.current += Math.min(delta, 0.1);
    group.current?.children.forEach((cloud, i) => {
      const [start, back, height, size, speed] = CLOUDS[i];
      const t = ((start + 1) / 2 + (time.current * speed) / (span * 2)) % 1;
      const across = (t * 2 - 1) * span;
      const depth = (bounds.halfX + bounds.halfZ) / 2 + back;
      cloud.position.set(
        bounds.cx + (across - depth) / Math.SQRT2,
        height,
        bounds.cz + (-across - depth) / Math.SQRT2,
      );
      // Thu nhỏ ở hai đầu để không thấy mây nhảy từ phải về trái.
      cloud.scale.setScalar(size * Math.min(1, Math.sin(t * Math.PI) * 4));
    });
  });
  return (
    <group ref={group}>
      {CLOUDS.map((_, i) => (
        <group key={i} rotation={[0, Math.PI / 4, 0]}>
          {PUFFS.map(([x, y, z, r], k) => (
            <mesh key={k} position={[x, y, z]}>
              <icosahedronGeometry args={[r, 2]} />
              <meshStandardMaterial color="#FFFFFF" emissive="#FFF1E2" emissiveIntensity={0.35} roughness={1} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

export function Environment({
  bounds,
  farms,
  links,
  moving,
}: {
  bounds: Bounds;
  farms: Farm[];
  links: FarmLink[];
  moving: boolean;
}) {
  // Trạng thái farm đổi liên tục lúc render, nhưng cây cối chỉ phụ thuộc vào vị trí.
  const layoutKey = farms.map((f) => `${f.id}@${f.slot}`).join("|") + links.map((l) => l.id).join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const scenery = useMemo(() => buildScenery(bounds, farms, links), [layoutKey]);
  return (
    <group>
      <Island bounds={bounds} />
      <Scatter parts={PINE} items={scenery.pines} />
      <Scatter parts={BROADLEAF} items={scenery.broadleaves} />
      <Scatter parts={BUSH} items={scenery.bushes} />
      <Scatter parts={ROCK} items={scenery.rocks} />
      <Scatter parts={TUFT} items={scenery.tufts} />
      <Scatter parts={FLOWER} items={scenery.flowers} />
      <Scatter parts={STONE} items={scenery.stones} />
      <Scatter parts={LANTERN} items={scenery.lanterns} />
      <Scatter parts={CRATE} items={scenery.crates} />
      <Scatter parts={FENCE} items={scenery.fences} />
      <Clouds bounds={bounds} moving={moving} />
    </group>
  );
}
