// Points in the room, and the viewpoint that looks at them, in millimetres. Up is +y. The film's points are the page's own:
// upright it stands at z = 0 and faces +z. It leans back around the level line through its middle, and they go with it.
import type { Point, Vec } from "../../../engine/film.js";

export const rad = Math.PI / 180;
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const go = (a: Vec, b: Vec, k: number): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];   // a + b * k
export const mix = (a: Vec, b: Vec, k: number): Vec => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export const across = (out: Vec): [Vec, Vec] => [[1, 0, 0], [0, out[2], -out[1]]];   // the two directions in a page that faces this way: to its right, and up along it
export const leant = ([x, y, z]: Vec, by: number): Vec => { const s = Math.sin(by * rad), c = Math.cos(by * rad); return [x, y * c + z * s, z * c - y * s]; };   // by: degrees

// A turntable: it looks at a target from an angle around it and an angle above it, both in degrees. Only the lens's own view can have a roll.
export type View = { target: Vec; az: number; el: number; dist: number; focal: number; roll?: number };   // focal in px
export type Look = { eye: Vec; right: Vec; up: Vec; back: Vec; focal: number; w: number; h: number };
export type Rect = [number, number, number, number];   // left, top, right, bottom

export const axes = (az: number, el: number): [Vec, Vec, Vec] => {
  const sa = Math.sin(az * rad), ca = Math.cos(az * rad), se = Math.sin(el * rad), ce = Math.cos(el * rad);
  return [[ca, 0, -sa], [-sa * se, ce, -ca * se], [sa * ce, se, ca * ce]];
};
export function look({ target, az, el, dist, focal, roll = 0 }: View, w: number, h: number): Look {
  const [right, up, back] = axes(az, el), c = Math.cos(roll * rad), s = Math.sin(roll * rad), turned = (a: Vec, b: Vec, k: number): Vec => go([a[0] * c, a[1] * c, a[2] * c], b, k);
  return { eye: go(target, back, dist), right: turned(right, up, -s), up: turned(up, right, s), back, focal, w, h };
}
export const NEAR = 1;
// Where a point lands in the window, in px, and how deep it is. Points behind the viewer have a depth under NEAR.
export function place(l: Look, p: Vec): [number, number, number] {
  const d = go(p, l.eye, -1), z = -dot(d, l.back), k = l.focal / Math.max(z, NEAR);
  return [l.w / 2 + dot(d, l.right) * k, l.h / 2 - dot(d, l.up) * k, z];
}
export const spot = (l: Look, p: Vec): Point | null => { const [x, y, z] = place(l, p); return z > NEAR ? [x, y] : null; };
export const ray = (l: Look, [x, y]: Point): Vec => go(go([-l.back[0], -l.back[1], -l.back[2]], l.right, (x - l.w / 2) / l.focal), l.up, (l.h / 2 - y) / l.focal);
// Where a window point meets the page's plane, or null when it never does.
export function onPlane(l: Look, at: Point, out: Vec): Vec | null {   // out: the way the page faces
  const r = ray(l, at), k = -dot(l.eye, out) / dot(r, out);
  return Number.isFinite(k) && k > 0 ? go(l.eye, r, k) : null;
}

// The view from an angle that shows all points inside a part of the window.
export function framing(points: Vec[], az: number, el: number, focal: number, [x0, y0, x1, y1]: Rect, w: number, h: number): View {
  let view: View = { target: points.reduce((sum, p) => go(sum, p, 1 / points.length), [0, 0, 0] as Vec), az, el, focal, dist: 8000 };
  for (let i = 0; i < 30; i++) {
    const l = look(view, w, h), at = points.map((p) => place(l, p)), xs = at.map((p) => p[0]), ys = at.map((p) => p[1]), mm = view.dist / focal;
    if (at.some((p) => p[2] < 100)) { view = { ...view, dist: view.dist * 1.5 }; continue; }
    const l0 = Math.min(...xs), r0 = Math.max(...xs), t0 = Math.min(...ys), b0 = Math.max(...ys);
    const target = go(go(view.target, l.right, ((l0 + r0) - (x0 + x1)) / 2 * mm), l.up, ((y0 + y1) - (t0 + b0)) / 2 * mm);
    view = { ...view, target, dist: view.dist * Math.max((r0 - l0) / (x1 - x0), (b0 - t0) / (y1 - y0)) };
  }
  return view;
}

// A view moved back, and then aside, only as far as it takes to have all points inside a part of the window.
export function kept(points: Vec[], view: View, [x0, y0, x1, y1]: Rect, w: number, h: number): View {
  for (let i = 0; i < 40; i++) {
    const l = look(view, w, h), at = points.map((p) => place(l, p)), xs = at.map((p) => p[0]), ys = at.map((p) => p[1]), mm = view.dist / view.focal;
    const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys), k = Math.max((right - left) / (x1 - x0), (bottom - top) / (y1 - y0));
    const dx = Math.max(0, right - x1) - Math.max(0, x0 - left), dy = Math.max(0, bottom - y1) - Math.max(0, y0 - top);
    if (k < 1.001 && Math.abs(dx) + Math.abs(dy) < 0.5) break;
    view = { ...view, dist: view.dist * Math.max(1, at.some((p) => p[2] < 100) ? 1.3 : k), target: go(go(view.target, l.right, dx * mm), l.up, -dy * mm) };
  }
  return view;
}

// The values that bring a point nearest to where the pointer is, starting from the ones it has. Directions in which
// the point barely moves on screen barely change, so nothing jumps when an arc is seen end on.
export function reach(from: number[], limits: Point[], most: number, at: (v: number[]) => Point | null, to: Point): number[] {
  let v = from;
  for (let n = 0; n < 8; n++) {
    const p = at(v);
    if (!p) return v;
    const e = [to[0] - p[0], to[1] - p[1]], h = most / 1000;
    const slope = v.map((_, i) => { const q = at(v.map((x, k) => (k === i ? x + h : x))) ?? p; return [(q[0] - p[0]) / h, (q[1] - p[1]) / h]; });
    const pull = slope.map((s) => s[0] * e[0] + s[1] * e[1]);
    const free = v.map((x, i) => (x > limits[i][0] || pull[i] > 0) && (x < limits[i][1] || pull[i] < 0));
    const s = slope.map((c, i) => (free[i] ? c : [0, 0])), g = pull.map((c, i) => (free[i] ? c : 0));
    const a = s[0][0] ** 2 + s[0][1] ** 2 + 4, d = v.length > 1 ? s[1][0] ** 2 + s[1][1] ** 2 + 4 : 1, b = v.length > 1 ? s[0][0] * s[1][0] + s[0][1] * s[1][1] : 0, det = a * d - b * b;
    const by = v.length > 1 ? [(d * g[0] - b * g[1]) / det, (a * g[1] - b * g[0]) / det] : [g[0] / a];
    v = v.map((x, i) => clamp(x + clamp(by[i], -most, most), limits[i][0], limits[i][1]));
  }
  return v;
}

// cubic-bezier(0.16, 1, 0.3, 1), the studio's curve.
export function ease(t: number) {
  if (t <= 0 || t >= 1) return clamp(t, 0, 1);
  const curve = (s: number, a: number, b: number) => 3 * s * (1 - s) ** 2 * a + 3 * s * s * (1 - s) * b + s ** 3;
  let low = 0, high = 1;
  for (let i = 0; i < 24; i++) { const s = (low + high) / 2; if (curve(s, 0.16, 0.3) < t) low = s; else high = s; }
  return curve(low, 1, 1);
}
export const smooth = (from: number, to: number, x: number) => { const t = clamp((x - from) / (to - from), 0, 1); return t * t * (3 - 2 * t); };
