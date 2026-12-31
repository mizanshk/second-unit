// The camera, its path, its frame and the things to grab, drawn over the page with a flat canvas: lines keep one
// width at any distance. Everything here is in front of the page, so from behind the page it is cut away instead.
import type { Point, Rig, Vec } from "../../../engine/film.js";
import { across, dot, go, mix, NEAR, place, rad, spot, type Look } from "./space";

const ink = (a: number) => `rgb(255 255 255 / ${a})`;
const SHADE = "rgb(10 10 10 / 0.5)";   // under a line, so it also reads on a light page
// The arcs around the camera have the colours of the axes they turn about, as in the widget (set.css): up, across, along the lens.
const TURNS = { yaw: "0.77 0.16 142", pitch: "0.68 0.17 24", roll: "0.76 0.12 225" };
const LAMP = "0.91 0.07 85";   // the light, a warm white
const UNDER = 0.35;   // how much of a line is left where it is seen through the floor

export type Lines = {
  look: Look; rig: Rig; path: Vec[]; page: Vec[]; floor: number; behind: boolean; lit: Vec[] | null; focusing: boolean; accent: string;
  beads: { at: Point | null; low: boolean; current: boolean; hot: boolean }[];   // low: under the floor
  aim: Point | null; focus: Vec[] | null;   // focus: where it stands and the ends of its three arms
  light: Light | null; handle: Point | null; arcs: { yaw: Vec[]; pitch: Vec[]; roll: Vec[] } | null;
  tip: Point | null; tips: Vec[] | null;   // the handle at the page's far edge, and the way it leans
  hot: string | null;   // what the pointer is on, or holds
};

// Where the light stands over the page and which way it hangs, with its rings on the page: how far across it is, and its heart, by which it is moved.
export type Light = { at: Vec; lamp: Vec; out: Vec; ring: Vec[]; heart: Vec[] };

// The parts of a line that lie on one side of something, cut where it crosses over. `side` is positive on that side.
function cut(line: Vec[], side: (p: Vec) => number): Vec[][] {
  const parts: Vec[][] = [];
  let part: Vec[] | null = null, was = 0;
  line.forEach((p, i) => {
    const now = side(p);
    if (i && now > 0 !== was > 0) {
      const edge = mix(line[i - 1], p, was / (was - now));
      if (now > 0) parts.push(part = [edge]); else { part!.push(edge); part = null; }
    }
    if (now > 0) { if (!part) parts.push(part = []); part.push(p); }
    was = now;
  });
  return parts;
}

export function drawLines(c: CanvasRenderingContext2D, s: Lines, show: number) {
  const { look: l, rig, floor } = s;
  const trace = (line: Vec[]) => {
    for (const part of cut(line, (p) => place(l, p)[2] - NEAR * 1.01)) part.forEach((p, i) => { const [x, y] = place(l, p); if (i) c.lineTo(x, y); else c.moveTo(x, y); });
  };
  const stroke = (width: number, colour: string | CanvasGradient, shade = 1.5) => {
    if (shade) { c.lineWidth = width + shade; c.strokeStyle = SHADE; c.stroke(); }
    c.lineWidth = width; c.strokeStyle = colour; c.stroke();
  };
  // A line in space. What lies under the floor is dimmed, so that heights can be told apart.
  const line = (points: Vec[], width: number, colour: string | CanvasGradient, shade?: number) => {
    for (const up of [1, -1]) {
      c.globalAlpha = up > 0 ? show : show * UNDER;
      c.beginPath(); cut(points, (p) => (p[1] - floor) * up).forEach(trace); stroke(width, colour, shade);
    }
    c.globalAlpha = show;
  };
  const disc = (at: Point, r: number, colour: string) => {
    c.beginPath(); c.arc(at[0], at[1], r + 1, 0, 7); c.fillStyle = SHADE; c.fill();
    c.beginPath(); c.arc(at[0], at[1], r, 0, 7); c.fillStyle = colour; c.fill();
  };

  const turning = (arc: Vec[], on: boolean, colour: string) => {
    line(arc, on ? 2.25 : 1.5, colour);
    for (const [end, before] of [[arc[0], arc[2]], [arc.at(-1)!, arc.at(-3)!]]) arrow(c, spot(l, before), spot(l, end), colour);
  };

  c.save();
  c.globalAlpha = show;
  c.lineJoin = "round";
  if (s.behind) {
    const outline = s.page.map((p) => spot(l, p));
    if (outline.every((p) => p !== null)) {
      c.beginPath(); c.rect(0, 0, l.w, l.h);
      outline.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p)));
      c.closePath(); c.clip("evenodd");
    }
  }

  const at = spot(l, rig.eye), [x, y, z] = rig.eye, low = y < floor;
  // Straight from the camera to a ring on the floor, so that its height reads. Dashed when it hangs under the floor.
  const foot: Vec = [x, floor, z], r = 7 * Math.max(place(l, foot)[2], NEAR) / l.focal;
  if (low) c.setLineDash([3, 3]);
  c.beginPath(); trace([rig.eye, foot]); stroke(1, ink(0.4), 0);
  c.setLineDash([]);
  c.beginPath(); trace(Array.from({ length: 25 }, (_, i): Vec => [x + r * Math.cos(i * Math.PI / 12), floor, z + r * Math.sin(i * Math.PI / 12)])); stroke(1, ink(0.6), 0);

  // What the lens sees: four thin lines towards the page, which fade on the way so they can't be taken for the path, and
  // a dotted outline on its plane.
  for (const corner of rig.corners) {
    const to = spot(l, corner);
    if (!at || !to) continue;
    const fade = c.createLinearGradient(...at, ...to);
    fade.addColorStop(0, ink(0.5)); fade.addColorStop(1, ink(0.08));
    line([rig.eye, corner], 1, fade, 0);
  }
  c.lineCap = "round"; c.setLineDash([0.01, 5]);
  line([...rig.corners, rig.corners[0]], s.hot === "frame" ? 2.75 : 1.75, ink(0.95), 2);
  c.setLineDash([]);

  if (s.lit) { c.beginPath(); trace([...s.lit, s.lit[0]]); stroke(2, s.focusing ? s.accent : ink(1)); }

  // The way the page leans, and where it is taken hold of.
  if (s.tips && s.tip) {
    const on = s.hot === "tip", colour = `oklch(${TURNS.pitch} / ${on ? 1 : 0.8})`, size = on ? 5 : 4;
    turning(s.tips, on, colour);
    disc(s.tip, size, "rgb(10 10 10)");
    c.beginPath(); c.arc(...s.tip, size, 0, 7); stroke(1.5, colour, 0);
  }

  // The camera is nearer than what stands on the page, so it goes over it.
  if (s.light) {
    const { at, lamp, out, ring, heart } = s.light, held = s.hot === "light", ink = (a: number) => `oklch(${LAMP} / ${a})`;
    c.beginPath(); trace(heart); c.fillStyle = ink(held ? 0.22 : 0.1); c.fill();
    line(heart, 1, ink(held ? 1 : 0.5), 1);
    line(ring, s.hot === "size" ? 2.25 : 1.5, ink(s.hot === "size" ? 1 : 0.8));
    c.setLineDash([2, 4]); c.beginPath(); trace([lamp, at]); stroke(1, ink(held ? 0.9 : 0.55), 0); c.setLineDash([]);
    shade(c, l, lamp, out, ink(held ? 1 : 0.85), held ? 1.75 : 1.5);
  }
  // Three arms that stand up from the point in focus, so that from any side some of them are seen.
  if (s.focus) {
    const [foot, ...ends] = s.focus, on = s.hot === "focus", from = spot(l, foot);
    c.beginPath(); for (const end of ends) trace([foot, end]); stroke(on ? 3 : 2.25, s.accent, 2);
    if (from) disc(from, on ? 3.5 : 2.75, s.accent);
  }
  // The aim's ring looks as it does through the lens.
  if (s.aim) { c.beginPath(); c.arc(...s.aim, 9, 0, 7); stroke(s.hot === "aim" ? 2.5 : 2, "#fff", 2); }

  line(s.path, 1.5, ink(0.62));
  for (const b of s.beads) if (b.at && !b.current) disc(b.at, b.hot ? 4 : 3, b.hot ? "#fff" : b.low ? "rgb(92 92 92)" : "rgb(168 168 168)");

  if (at) {
    if (s.arcs) {
      for (const name of ["yaw", "pitch", "roll"] as const) {
        const on = s.hot === name;
        turning(s.arcs[name], on, `oklch(${TURNS[name]} / ${on ? 1 : 0.8})`);
      }
      if (s.handle) {
        const on = s.hot === "width", size = on ? 5 : 4;
        c.beginPath(); c.moveTo(...at); c.lineTo(...s.handle); stroke(1, ink(on ? 1 : 0.62));
        disc(s.handle, size, "rgb(10 10 10)");
        c.beginPath(); c.arc(...s.handle, size, 0, 7); stroke(1.5, ink(on ? 1 : 0.85), 0);
      }
    }
    const held = s.hot === "camera";
    body(c, l, rig, ink(held ? 1 : low ? 0.55 : 0.86), held ? 1.5 : 1.25);
  }
  const current = s.beads.find((b) => b.current);
  if (current?.at) disc(current.at, current.hot ? 4.5 : 3.75, "#fff");
  c.restore();
}

function arrow(c: CanvasRenderingContext2D, from: Point | null, to: Point | null, colour: string) {
  if (!from || !to) return;
  const dx = to[0] - from[0], dy = to[1] - from[1], long = Math.hypot(dx, dy);
  if (long < 1) return;
  const [ux, uy] = [dx / long * 4, dy / long * 4];
  c.beginPath(); c.moveTo(to[0] - ux - uy, to[1] - uy + ux); c.lineTo(...to); c.lineTo(to[0] - ux + uy, to[1] - uy - ux);
  c.lineWidth = 1.25; c.strokeStyle = colour; c.stroke();
}

// The lamp, the same size on screen wherever it hangs: a shade that opens towards the page. Sizes in px.
const SHADE_OF = { top: 4, mouth: 11, high: 15 };
function shade(c: CanvasRenderingContext2D, l: Look, lamp: Vec, out: Vec, colour: string, width: number) {
  const mm = Math.max(place(l, lamp)[2], NEAR) / l.focal, { top, mouth, high } = SHADE_OF, [a, b] = across(out);
  const rim = (r: number, up: number) => Array.from({ length: 25 }, (_, i): Point => { const t = i * Math.PI / 12, p = place(l, go(go(go(lamp, out, up * mm), a, r * mm * Math.cos(t)), b, r * mm * Math.sin(t))); return [p[0], p[1]]; });
  const rims = [rim(top, high), rim(mouth, 0)], way = rims.map((ring) => ring.reduce((sum, p) => [sum[0] + p[0] / 25, sum[1] + p[1] / 25], [0, 0])), [dx, dy] = [way[1][0] - way[0][0], way[1][1] - way[0][1]];
  const ends = (ring: Point[]) => { const off = (p: Point) => p[0] * dy - p[1] * dx; return [ring.reduce((m, p) => (off(p) < off(m) ? p : m)), ring.reduce((m, p) => (off(p) > off(m) ? p : m))]; };   // what is seen of its sides
  const [[t0, t1], [m0, m1]] = rims.map(ends);
  c.lineWidth = width; c.strokeStyle = colour; c.fillStyle = "rgb(20 20 20 / 0.94)";
  const loop = (points: Point[]) => { c.beginPath(); points.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.closePath(); c.fill(); }, rounds = rims.map((ring) => () => { loop(ring); c.stroke(); });
  const sides = () => { loop([t0, t1, m1, m0]); c.beginPath(); c.moveTo(...t0); c.lineTo(...m0); c.moveTo(...t1); c.lineTo(...m1); c.stroke(); };
  const parts = [rounds[1], sides, rounds[0]];
  if (dot(go(l.eye, lamp, -1), out) < 0) parts.reverse();   // from under it one looks into it
  for (const draw of parts) draw();
}

// The camera itself, the same size on screen wherever it stands. A box behind the lens, a pyramid open towards the
// page, and a finder on top so that up is plain to see. Sizes in px.
const BOX = { x: 11, y: 7.5, near: 5, far: 29 }, FINDER = { x: 4, y: 11.5, near: 11, far: 22 }, MOUTH = { x: 13, z: -17 };
export const BODY = [-17, 29] as const;   // from the mouth to the back
export const inBody = (l: Look, rig: Rig) => {
  const mm = Math.max(place(l, rig.eye)[2], NEAR) / l.focal;
  return (x: number, y: number, z: number) => go(go(go(rig.eye, rig.right, x * mm), rig.up, y * mm), rig.back, z * mm);
};
// The arc over the finder, along which the camera is rolled: the point on it so many degrees from the top.
export const onRoll = (l: Look, rig: Rig) => { const at = inBody(l, rig); return (degrees: number) => at(34 * Math.sin(degrees * rad), 34 * Math.cos(degrees * rad), FINDER.near); };
function body(c: CanvasRenderingContext2D, l: Look, rig: Rig, colour: string, width: number) {
  const at = inBody(l, rig), put = (x: number, y: number, z: number) => { const p = place(l, at(x, y, z)); return [p[0], p[1]] as Point; };
  const face = (points: Point[], fill: string) => {   // only faces turned to the viewer are drawn, so the box hides its own back
    c.beginPath(); points.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.closePath();
    c.fillStyle = fill; c.fill();
    c.lineWidth = width; c.strokeStyle = colour; c.stroke();
  };
  const facing = (p: Point[]) => p.reduce((sum, a, i) => { const b = p[(i + 1) % p.length]; return sum + a[0] * b[1] - b[0] * a[1]; }, 0) < 0;
  const box = ({ x, y, near, far }: typeof BOX, bottom: number) => {
    const p = (sx: number, top: boolean, z: number) => put(sx * x, top ? y : bottom, z);
    const faces = [
      [p(-1, false, far), p(1, false, far), p(1, true, far), p(-1, true, far)],
      [p(1, false, near), p(-1, false, near), p(-1, true, near), p(1, true, near)],
      [p(1, false, far), p(1, false, near), p(1, true, near), p(1, true, far)],
      [p(-1, false, near), p(-1, false, far), p(-1, true, far), p(-1, true, near)],
      [p(-1, true, far), p(1, true, far), p(1, true, near), p(-1, true, near)],
      [p(-1, false, near), p(1, false, near), p(1, false, far), p(-1, false, far)],
    ];
    for (const f of faces) if (facing(f)) face(f, "rgb(20 20 20 / 0.94)");
  };
  const mouth = () => {
    const y = MOUTH.x * rig.half[1] / rig.half[0], tip = put(0, 0, 0), rim = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([sx, sy]) => put(sx * MOUTH.x, sy * y, MOUTH.z));
    rim.forEach((p, i) => face([tip, p, rim[(i + 1) % 4]], "rgb(20 20 20 / 0.35)"));
  };
  // The far parts first. The viewer is behind the camera, or above it, when it lies further along those axes.
  const seen = go(l.eye, rig.eye, -1), boxes = [() => box(BOX, -BOX.y), () => box(FINDER, BOX.y)];
  if (dot(seen, rig.up) < 0) boxes.reverse();
  const parts = [mouth, ...boxes];
  if (dot(seen, rig.back) < 0) parts.push(parts.shift()!);
  for (const draw of parts) draw();
}
