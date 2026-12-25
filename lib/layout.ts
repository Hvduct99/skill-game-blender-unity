import type { Farm, Slot } from "@/types/farm";

/** Khoảng cách giữa tâm hai ô liền nhau. */
export const CELL = 15;
/** Từ tâm farm ngoài cùng tới mép đảo. */
const MARGIN = 6.6;
/** Đảo luôn phủ ít nhất các ô từ -1 tới 1, để Blender Hub nằm chính giữa. */
const CORE = 1;

/** Bán kính nền của từng farm. Blender Hub to hơn các trạm khác. */
export const padRadius = (farm: Farm) => (farm.building === "studio" ? 6.3 : 3.8);

export function slotToWorld([col, row]: Slot): [number, number] {
  return [col * CELL, row * CELL];
}

const same = (a: Slot, b: Slot) => a[0] === b[0] && a[1] === b[1];
const dist = (a: Slot, b: Slot) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Chọn ô trống gần các farm được nối nhất; hoà thì ưu tiên ô gần tâm, rồi ô phía trước. */
export function findFreeSlot(farms: Farm[], neighbours: Farm[]): Slot {
  const taken = farms.map((f) => f.slot);
  const reach = Math.ceil(Math.sqrt(farms.length)) + 1;
  let best: Slot = [0, 1];
  let bestScore = Infinity;
  for (let col = -reach; col <= reach; col++) {
    for (let row = -reach; row <= reach; row++) {
      const slot: Slot = [col, row];
      if (taken.some((t) => same(t, slot))) continue;
      const toLinks = neighbours.reduce((sum, n) => sum + dist(n.slot, slot), 0);
      const score = toLinks * 10 + dist([0, 0], slot) - (col + row) * 0.01;
      if (score < bestScore) {
        bestScore = score;
        best = slot;
      }
    }
  }
  return best;
}

export interface Bounds {
  cx: number;
  cz: number;
  halfX: number;
  halfZ: number;
}

export function getBounds(farms: Farm[]): Bounds {
  const cols = [...farms.map((f) => f.slot[0]), -CORE, CORE];
  const rows = [...farms.map((f) => f.slot[1]), -CORE, CORE];
  const [x0, z0] = slotToWorld([Math.min(...cols), Math.min(...rows)]);
  const [x1, z1] = slotToWorld([Math.max(...cols), Math.max(...rows)]);
  return {
    cx: (x0 + x1) / 2,
    cz: (z0 + z1) / 2,
    halfX: (x1 - x0) / 2 + MARGIN,
    halfZ: (z1 - z0) / 2 + MARGIN,
  };
}
