import * as THREE from "three";
import type { Farm, FarmLink } from "@/types/farm";
import { pathCurve, pipeCurve } from "./curves";
import { padRadius, slotToWorld, type Bounds } from "./layout";

export interface Item {
  x: number;
  z: number;
  /** Cỡ. */
  s: number;
  /** Góc xoay quanh trục đứng. */
  r: number;
  /** Độ cao đặt, mặc định 0. */
  y?: number;
}

export interface Scenery {
  pines: Item[];
  broadleaves: Item[];
  bushes: Item[];
  rocks: Item[];
  tufts: Item[];
  flowers: Item[];
  stones: Item[];
  lanterns: Item[];
  crates: Item[];
  fences: Item[];
}

/** Số ngẫu nhiên cố định theo ô, để thêm farm mới thì cây cũ vẫn đứng yên. */
function hash(ix: number, iz: number, salt: number) {
  const n = Math.sin(ix * 127.1 + iz * 311.7 + salt * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

const STEP = 1.9;
const FENCE = 2.4;
export const CORNER = 5.5;

export function buildScenery(bounds: Bounds, farms: Farm[], links: FarmLink[]): Scenery {
  const out: Scenery = {
    pines: [], broadleaves: [], bushes: [], rocks: [], tufts: [], flowers: [],
    stones: [], lanterns: [], crates: [], fences: [],
  };
  const centers = farms.map((f) => ({ at: slotToWorld(f.slot), pad: padRadius(f) }));
  const lines: THREE.Vector3[] = [];

  for (const link of links) {
    const from = farms.find((f) => f.id === link.from);
    const to = farms.find((f) => f.id === link.to);
    if (from && to) lines.push(...pipeCurve(from, to, farms).getSpacedPoints(24).filter((p) => p.y < 3));
  }

  // Mỗi farm có một lối đá nối tới farm gần nhất đã có trước nó.
  farms.forEach((farm, i) => {
    if (i === 0) return;
    const [x, z] = slotToWorld(farm.slot);
    const range = (f: Farm) => Math.hypot(slotToWorld(f.slot)[0] - x, slotToWorld(f.slot)[1] - z);
    const nearest = farms.slice(0, i).reduce((a, b) => (range(b) < range(a) ? b : a));
    const curve = pathCurve(nearest, farm);
    const count = Math.max(2, Math.round(curve.getLength() / 0.62));
    for (let k = 0; k <= count; k++) {
      const p = curve.getPointAt(k / count);
      lines.push(p);
      const t = curve.getTangentAt(k / count);
      const off = (k % 2 ? 0.42 : -0.42) + (hash(k, i, 5) - 0.5) * 0.25;
      out.stones.push({ x: p.x - t.z * off, z: p.z + t.x * off, s: 0.42 + hash(k, i, 6) * 0.16, r: hash(k, i, 7) * 6 });
    }
    [0.2, 0.8].forEach((at, k) => {
      const p = curve.getPointAt(at);
      const t = curve.getTangentAt(at);
      const side = k ? 1.35 : -1.35;
      out.lanterns.push({ x: p.x - t.z * side, z: p.z + t.x * side, s: 1, r: 0 });
    });
  });

  const toLines = (x: number, z: number) =>
    lines.reduce((min, p) => Math.min(min, Math.hypot(p.x - x, p.z - z)), Infinity);
  const toFarms = (x: number, z: number) =>
    centers.reduce((min, c) => Math.min(min, Math.hypot(c.at[0] - x, c.at[1] - z) - c.pad), Infinity);
  /** Cây ở đây có che một công trình khi nhìn từ góc mặc định không? */
  const hidesFarm = (x: number, z: number) =>
    centers.some(({ at, pad }) => {
      const dx = x - at[0];
      const dz = z - at[1];
      const along = (dx + dz) / Math.SQRT2;
      const across = Math.abs(dx - dz) / Math.SQRT2;
      return along > 0 && along < pad + 5 && across < pad;
    });

  // Thùng gỗ đặt cạnh mỗi trạm, ở hướng thoáng nhất.
  farms.forEach((farm, i) => {
    const [x, z] = slotToWorld(farm.slot);
    const reach = padRadius(farm) + 1.1;
    const spots = Array.from({ length: 12 }, (_, k) => (k * Math.PI) / 6).map((a) => {
      const p: [number, number] = [x + Math.cos(a) * reach, z + Math.sin(a) * reach];
      return { p, room: toLines(...p) };
    });
    const { p } = spots.reduce((a, b) => (b.room > a.room + 0.01 ? b : a));
    lines.push(new THREE.Vector3(p[0], 0, p[1]));
    out.crates.push(
      { x: p[0], z: p[1], s: 1, r: 0.3 + i },
      { x: p[0] + 0.95, z: p[1] - 0.35, s: 0.8, r: 0.9 + i },
      { x: p[0] + 0.05, z: p[1], s: 0.7, r: 1.2 + i, y: 0.9 },
    );
  });

  const { cx, cz, halfX, halfZ } = bounds;
  // Hàng rào chạy dọc bốn cạnh, chừa góc bo tròn và vài khoảng trống.
  const edge = (length: number, place: (t: number) => [number, number], turn: number, salt: number) => {
    const count = Math.floor((length - CORNER) / FENCE);
    for (let i = -count; i < count; i += 2) {
      if (hash(i, salt, 9) < 0.2) continue;
      const [x, z] = place(((i + 1) * FENCE) / 2);
      out.fences.push({ x, z, s: 1, r: turn });
    }
  };
  edge(halfX, (t) => [cx + t, cz + halfZ - 0.7], 0, 1);
  edge(halfX, (t) => [cx + t, cz - halfZ + 0.7], 0, 2);
  edge(halfZ, (t) => [cx + halfX - 0.7, cz + t], Math.PI / 2, 3);
  edge(halfZ, (t) => [cx - halfX + 0.7, cz + t], Math.PI / 2, 4);

  const x0 = Math.ceil((cx - halfX) / STEP);
  const x1 = Math.floor((cx + halfX) / STEP);
  const z0 = Math.ceil((cz - halfZ) / STEP);
  const z1 = Math.floor((cz + halfZ) / STEP);
  for (let ix = x0; ix <= x1; ix++) {
    for (let iz = z0; iz <= z1; iz++) {
      const x = (ix + (hash(ix, iz, 1) - 0.5) * 0.8) * STEP;
      const z = (iz + (hash(ix, iz, 2) - 0.5) * 0.8) * STEP;
      // Khoảng cách tới mép, có tính góc bo tròn.
      const qx = Math.abs(x - cx) - (halfX - CORNER);
      const qz = Math.abs(z - cz) - (halfZ - CORNER);
      const fromEdge = CORNER - Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) - Math.min(Math.max(qx, qz), 0);
      const farm = toFarms(x, z);
      const line = toLines(x, z);
      if (fromEdge < 0.5 || farm < 0.5 || line < 0.9) continue;

      const pick = hash(ix, iz, 3);
      const vary = hash(ix, iz, 4);
      const item: Item = { x, z, s: 1, r: vary * Math.PI * 2 };
      const roomy = fromEdge > 1.7 && farm > 1.6 && line > 1.9;
      if (pick < 0.17 && roomy && !hidesFarm(x, z)) {
        (vary < 0.55 ? out.pines : out.broadleaves).push({ ...item, s: 0.85 + hash(ix, iz, 8) * 0.75 });
      } else if (pick < 0.24 && fromEdge > 1.4) {
        out.rocks.push({ ...item, s: 0.35 + vary * 0.6 });
      } else if (pick < 0.33 && fromEdge > 1.4) {
        out.bushes.push({ ...item, s: 0.6 + vary * 0.5 });
      } else if (pick < 0.47) {
        out.flowers.push({ ...item, s: 0.8 + vary * 0.5 });
      } else {
        out.tufts.push({ ...item, s: 0.8 + vary * 0.7 });
      }
    }
  }
  return out;
}
