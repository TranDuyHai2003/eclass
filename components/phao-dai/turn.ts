/**
 * Xoay góc nhìn (PLAN-do-hoa-moi mục 11): hướng máy quay là biến dùng chung của mọi vật liệu, card hình tự hạ bìa đất phía xa,
 * tự thu nhỏ cây che đường. Xoay không phải dựng lại cảnh nên máy yếu vẫn mượt. Công thức bằng JS ở terrain.ts (test so hai bên).
 */
import * as THREE from "three";
import { DROP, rimOf, SECTORS } from "./terrain";

/** sin, cos của góc máy; phần thứ ba: góc lệch so với hướng gốc, tính bằng số múi (0…SECTORS) */
export const TURN = { value: new THREE.Vector3(0, 1, 0) };
/** Nửa rộng, nửa sâu vùng chơi của bản đồ đang hiện; phần thứ ba: bìa rừng cách tâm bao xa ở góc đang nhìn */
export const FIELD = { value: new THREE.Vector3(12, 8, 14.5) };
/** Giây, cho bóng mây trôi */
export const CLOUD = { value: 0 };

export function setTurn(az: number, base: number) {
  const k = (az - base) / (Math.PI * 2);
  TURN.value.set(Math.sin(az), Math.cos(az), (k - Math.floor(k)) * SECTORS);
  FIELD.value.z = rimOf(az, base > 1);
}

const f = (n: number) => n.toFixed(4);

/** Xa máy quay, ngang màn hình, độ dâng đồi, độ sụt sau bìa rừng */
export const LAND_GLSL = `uniform vec3 uTurn;
uniform vec3 uField;
float landFar(vec2 p) { return -(p.x * uTurn.x + p.y * uTurn.y); }
float landSide(vec2 p) { return p.x * uTurn.y - p.y * uTurn.x; }
float landLift(vec2 p) { return smoothstep(2.0, 14.0, landFar(p)); }
float landDrop(vec2 p) {
  float side = landSide(p);
  float rim = landFar(p) - uField.z - 1.6 * sin(side * 0.21 + 1.0) - 0.8 * sin(side * 0.53);
  return smoothstep(0.0, 9.0, rim) * ${f(DROP)};
}`;

/**
 * Vật trong khối gộp: aItem = gốc x, gốc z, múi nhìn thấy (bit), loại + số kèm (batch.ts). `itemSpot` đặt lại điểm `p`.
 * Loại 1: trong vùng chơi, che đường thì co lại; loại 2: ngoài vùng chơi, đứng trước máy quay thì biến mất, đất dâng sụt thì theo.
 */
export const ITEM_GLSL = `${LAND_GLSL}
attribute vec4 aItem;
float itemSeen(float bits, float at) { return mod(floor(bits / exp2(mod(at, ${f(SECTORS)}))), 2.0); }
vec3 itemSpot(vec3 p) {
  float kind = floor(aItem.w / 16384.0);
  if (kind < 0.5) return p;
  vec2 root = aItem.xy / 256.0 - 128.0;
  float extra = (aItem.w - kind * 16384.0) / 16383.0;
  float size = 1.0;
  float lift = 0.0;
  if (kind < 1.5) {
    float at = floor(uTurn.z);
    size = mix(extra, 1.0, mix(itemSeen(aItem.z, at), itemSeen(aItem.z, at + 1.0), smoothstep(0.1, 0.9, uTurn.z - at)));
  } else {
    float far = landFar(root);
    float half_ = abs(uTurn.y) * uField.x + abs(uTurn.x) * uField.y + 3.0 - far * 0.4;
    size = max(smoothstep(1.0, 3.0, far), smoothstep(-1.5, 1.5, abs(landSide(root)) - half_)) * smoothstep(-9.0, -5.0, far);
    lift = extra * 4.0 * landLift(root) - landDrop(root);
  }
  return vec3(root.x + (p.x - root.x) * size, p.y * size + lift, root.y + (p.z - root.y) * size);
}`;

/** Bóng mây trôi chậm trên mặt đất, cây, nhà: nhân vào màu. `p` là toạ độ thế giới */
export const CLOUD_GLSL = `uniform float uCloud;
float cloudShade(vec2 p) {
  p += vec2(uCloud * 0.55, uCloud * 0.22);
  float c = sin(p.x * 0.19 + sin(p.y * 0.13) * 1.7) * sin(p.y * 0.23 + sin(p.x * 0.11 + 1.3) * 1.5) + 0.35 * sin(p.x * 0.47 + p.y * 0.39);
  return 1.05 - 0.31 * smoothstep(0.0, 0.8, c);
}`;

export const turnUniforms = () => ({ uTurn: TURN, uField: FIELD });
