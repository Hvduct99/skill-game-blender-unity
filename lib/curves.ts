import * as THREE from "three";
import type { Farm } from "@/types/farm";
import { CELL, padRadius, slotToWorld } from "./layout";

export const PIPE_HEIGHT = 0.8;
const UP = new THREE.Vector3(0, 1, 0);

function distanceToSegment(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) {
  return new THREE.Line3(a, b).closestPointToPoint(p, true, new THREE.Vector3()).distanceTo(p);
}

/** Hướng cong: ra xa tâm đảo. Đường đi thẳng vào tâm thì luôn cong về một phía. */
function bowSide(a: THREE.Vector3, b: THREE.Vector3, dir: THREE.Vector3) {
  const side = new THREE.Vector3().crossVectors(dir, UP);
  const middle = a.clone().add(b).multiplyScalar(0.5);
  return side.dot(middle) < -0.01 ? side.negate() : side;
}

/** Ống dẫn giữa hai farm: uốn cong sát đất, hoặc vòng lên cao nếu có farm chắn giữa. */
export function pipeCurve(from: Farm, to: Farm, farms: Farm[]): THREE.CatmullRomCurve3 {
  const [ax, az] = slotToWorld(from.slot);
  const [bx, bz] = slotToWorld(to.slot);
  const a = new THREE.Vector3(ax, 0, az);
  const b = new THREE.Vector3(bx, 0, bz);
  const length = a.distanceTo(b);
  const dir = b.clone().sub(a).normalize();
  const side = bowSide(a, b, dir);

  const blocked = farms.some((f) => {
    if (f.id === from.id || f.id === to.id) return false;
    const [x, z] = slotToWorld(f.slot);
    return distanceToSegment(new THREE.Vector3(x, 0, z), a, b) < padRadius(f) + 0.5;
  });

  // Hai đầu nằm trên mép nền, xoay nhẹ sang bên cong để chừa chỗ cho lối đi.
  const lean = 0.35;
  const start = a.clone().addScaledVector(dir.clone().addScaledVector(side, lean).normalize(), padRadius(from) + 0.2);
  const end = b.clone().addScaledVector(dir.clone().negate().addScaledVector(side, lean).normalize(), padRadius(to) + 0.2);

  const points = [0, 0.2, 0.5, 0.8, 1].map((t) => {
    const swell = Math.sin(t * Math.PI);
    return start
      .clone()
      .lerp(end, t)
      .addScaledVector(side, swell * (blocked ? 0 : length * 0.09))
      .setY(PIPE_HEIGHT + (blocked ? Math.min(swell * 1.15, 1) * (7 + length * 0.12) : swell * 0.35));
  });
  return new THREE.CatmullRomCurve3(points, false, "centripetal");
}

/** Lối đi lát đá từ Blender Hub tới một farm, cong ngược phía với ống. */
export function pathCurve(from: Farm, to: Farm): THREE.CatmullRomCurve3 {
  const [ax, az] = slotToWorld(from.slot);
  const [bx, bz] = slotToWorld(to.slot);
  const a = new THREE.Vector3(ax, 0, az);
  const b = new THREE.Vector3(bx, 0, bz);
  const dir = b.clone().sub(a).normalize();
  const side = bowSide(a, b, dir).negate();
  const start = a.clone().addScaledVector(dir.clone().addScaledVector(side, 0.45).normalize(), padRadius(from));
  const end = b.clone().addScaledVector(dir.clone().negate().addScaledVector(side, 0.3).normalize(), padRadius(to));
  const bend = Math.min(a.distanceTo(b), CELL * 1.5) * 0.08;
  return new THREE.CatmullRomCurve3([
    start,
    start.clone().lerp(end, 0.33).addScaledVector(side, bend),
    start.clone().lerp(end, 0.66).addScaledVector(side, bend * 0.4),
    end,
  ]);
}
