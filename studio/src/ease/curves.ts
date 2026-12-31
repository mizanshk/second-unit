// The curve a move follows: which keys it runs between, the two handles that draw it, and the ones to start from.
import type { Curve, Ease, Pose, Shot } from "../../../engine/film.js";
import { easeOf } from "../../../engine/ease.js";
import { film } from "../stage";
import { getState } from "../store";

// What the names look like as a curve. The first is the closest there is; the other two are exact.
const DRAWN: Record<string, Curve> = { smootherstep: [0.5, 0, 0.5, 1], smoothstep: [0.33, 0, 0.67, 1], linear: [0.33, 0.33, 0.67, 0.67] };
export const LEVELS = ["Soft", "Medium", "Strong"];
export const STARTS: [name: string, does: string, curves: Curve[]][] = [
  ["Ease in", "Starts slowly", [[0.11, 0, 0.5, 0], [0.32, 0, 0.67, 0], [0.7, 0, 0.84, 0]]],
  ["Ease out", "Stops slowly", [[0.5, 1, 0.89, 1], [0.33, 1, 0.68, 1], [0.16, 1, 0.3, 1]]],
  ["Ease in-out", "Starts and stops slowly", [[0.45, 0, 0.55, 1], [0.65, 0, 0.35, 1], [0.87, 0, 0.13, 1]]],
  ["Overshoot", "Goes a little past, then settles", [[0.34, 1.3, 0.64, 1], [0.34, 1.45, 0.64, 1], [0.34, 1.5, 0.64, 1.1]]],   // 3, 7 and 12 percent past
];

// The move at a key: from the key it sets off at to the next one that is not just on the way.
export function moveAt({ keys }: Shot, i: number): { from: number; to: number; ease?: Ease } {
  let from = i, to = i + 1;
  while (from > 0 && keys[from].ease === "pass") from--;
  while (to < keys.length - 1 && keys[to].ease === "pass") to++;
  return { from, to, ease: keys[from].ease === "pass" ? undefined : keys[from].ease };
}

// A move that flows has no ease, and each value its own way through. This is the way of the one that changes most.
const FLOWS: [name: string, read: (p: Pose) => number][] = [["Target", (p) => p.at[0] / 1440], ["Target", (p) => p.at[1] / 900], ["Focus", (p) => p.focus[0] / 1440], ["Focus", (p) => p.focus[1] / 900], ["Visible width", (p) => Math.log(p.width) / 2], ["Orbit", (p) => p.yaw / 60], ["Tilt", (p) => p.pitch / 45], ["Roll", (p) => (p.roll ?? 0) / 90], ["Aperture", (p) => Math.log(p.fstop) / 2.5]];
const poseAt = (time: number) => film!.stateAt({ scene: getState().scene, time });
function flowing(a: number, b: number): Curve {
  const near = (b - a) / 1000, [p, p2, q2, q] = [a, a + near, b - near, b].map(poseAt);
  const by = (f: (p: Pose) => number) => Math.abs(f(q) - f(p)), most = FLOWS.map(([, read]) => read).reduce((x, y) => (by(y) > by(x) ? y : x)), all = most(q) - most(p);
  if (Math.abs(all) < 1e-6) return DRAWN.linear;
  const two = (v: number) => Number(v.toFixed(2));
  return [0.33, two((most(p2) - most(p)) / all * 1000 / 3), 0.67, two(1 - (most(q) - most(q2)) / all * 1000 / 3)];
}

export type Drawing = { handles: Curve; line: (u: number) => number };
export function drawingOf(shot: Shot, { from, to, ease }: ReturnType<typeof moveAt>): Drawing {
  const handles = Array.isArray(ease) ? ease : ease ? DRAWN[ease] : flowing(shot.keys[from].t, shot.keys[to].t);
  return { handles, line: easeOf(ease ?? handles) };
}
// The values that leave the curve, because a key on the way holds them somewhere else or they run between other keys.
export function astray(shot: Shot, { from, to, ease }: ReturnType<typeof moveAt>, line: Drawing["line"]): string[] {
  if (!ease) return [];
  const { keys } = shot, a = keys[from].t, b = keys[to].t, [p, q] = [a, b].map(poseAt), on = [0.2, 0.4, 0.6, 0.8].map((u) => [line(u), poseAt(a + (b - a) * u)] as const);
  return [...new Set(FLOWS.filter(([, read]) => on.some(([k, s]) => Math.abs(read(p) + (read(q) - read(p)) * k - read(s)) > 1e-4)).map(([name]) => name))];
}
// The curve as an SVG path, in a square whose x runs 0..1 and whose y runs down from 1 to 0.
export const pathOf = (line: Drawing["line"], steps = 128) => Array.from({ length: steps + 1 }, (_, i) => `${i ? "L" : "M"}${(i / steps).toFixed(4)} ${(1 - line(i / steps)).toFixed(4)}`).join("");
