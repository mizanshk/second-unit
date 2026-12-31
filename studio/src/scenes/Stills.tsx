// The strip of stills in the Scenes row: what the camera sees along each scene, one picture beside the other, and more of
// them the closer one looks, down to one for each frame. Those near the part in view are drawn while nothing else goes on,
// one at a time and with few samples, and kept. Until one is there its neighbour stands in for it.
import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { scenesOf } from "../../../engine/scenes.js";
import { film, isAtRest, picturesSeen, standIn, whenAtRest } from "../stage";
import { getState, useStore, type Page } from "../store";
import { getView, useSpan } from "../timeline/view";
import type { Lane } from "../Timeline";

const HIGH = 46, SAMPLES = 16, KEEP = 500;   // px: the row; KEEP: how many are kept

type Still = { is: string; time: number; page: string; picture: ImageData };
type Strip = { canvas: HTMLCanvasElement; lane: Lane; left: number; right: number };   // px from the start of the film
type Missing = { canvas: HTMLCanvasElement; i: number; at: { scene: number; time: number }; page: string; is: string; x: number };
let strips: Strip[] = [], scale = 0, span = [0, 0], stale = false, busy = false, drawn = 0, filled = false;   // scale: px for a second; span: the part that is wanted; stale: something may have changed since the last look; filled: the row was full once
const have = new WeakMap<HTMLCanvasElement, { from: number; stills: (Still | undefined)[] }>(), kept = new Map<string, ImageData>();

// What a still shows: the page, the camera while its shutter is open, and all that scenes share. While that is the same, so is the still.
const met = new WeakMap<Page, number>();   // a page that was filmed again is another one
let count = 0;
function lookOf({ scene, time }: { scene: number; time: number }) {
  const s = getState(), { plate: { from: _, ...plate }, pageAngle, fps, lens, field, look, cursor } = scenesOf(s.whole)[scene], page = s.data!.pages.find((p) => p.plate === plate.dir)!;
  if (!met.has(page)) met.set(page, ++count);
  const poses = [time, time + lens.shutter / 360 / fps].map((t) => ({ ...film!.stateAt({ scene, time: t }), scene: 0, pointer: film!.pointerAt({ scene, time: t }) }));
  return JSON.stringify([met.get(page), film!.sourceAt({ scene, time }), plate, pageAngle, lens, field, look, field.image && picturesSeen(), cursor?.size, poses], (_, v) => (typeof v === "number" ? Number(v.toFixed(4)) : v));
}

const idle = () => new Promise<void>((ok) => { if ("requestIdleCallback" in window) requestIdleCallback(() => ok()); else setTimeout(ok, 50); });
async function draw() {
  if (busy) return;   // it goes on by itself
  busy = true;
  while (stale && isAtRest()) { stale = false; if (filled) await idle(); if (await pass()) filled = true; else stale = true; endSweep(); }
  busy = false;
}
const sizeOf = () => { const { size } = getState().whole, h = Math.round(HIGH * devicePixelRatio), w = Math.round(h * size[0] / size[1]); return { h, w, wide: w / devicePixelRatio }; };
function put(canvas: HTMLCanvasElement, i: number, still: Still, arrives = false) {
  const { picture } = still, stills = have.get(canvas)!.stills;
  if (arrives) arrive(canvas, i, picture, !stills[i]);
  stills[i] = still;
  canvas.getContext("2d")!.putImageData(picture, i * picture.width, 0);
}
// While the row fills for the first time, one soft edge goes over it, always on its way to the end of what is there. So a still
// shows from the moment it is there, and all of them come in one motion that is as fast as they are drawn.
let edge: HTMLElement | null = null;
function sweepTo(canvas: HTMLCanvasElement, x: number) {   // x: px from the start of the film
  const { left, seen } = getView();
  if (!edge) {
    const row = canvas.closest<HTMLElement>(".stills")!;
    edge = document.createElement("i"); edge.className = "sweep"; edge.style.cssText = `left: ${left}px; width: ${Math.min(seen, row.offsetWidth - left)}px`;   // not past the end of the film
    row.append(edge);
    edge.getBoundingClientRect();   // it starts from the left
  }
  edge.style.setProperty("--to", `${Math.min(Math.max(0, x - left), seen)}px`);
}
function endSweep() {   // also when something came between
  if (!edge) return;
  const last = edge;
  edge = null; last.style.setProperty("--to", "100%");
  setTimeout(() => last.remove(), 260);
}
// One that takes the place of another fades. People who ask for less motion get no edge.
function arrive(canvas: HTMLCanvasElement, i: number, still: ImageData, first: boolean) {
  const { width: w, height: h } = still, wide = w / devicePixelRatio;
  if (first) {
    if (!filled && !matchMedia("(prefers-reduced-motion: reduce)").matches) sweepTo(canvas, strips.find((s) => s.canvas === canvas)!.left + (have.get(canvas)!.from + i + 1) * wide);
    return;
  }
  const lid = document.createElement("i"), top = document.createElement("canvas");
  top.width = w; top.height = h;
  top.getContext("2d")!.drawImage(canvas, -i * w, 0);
  lid.style.cssText = `width: ${wide}px; left: calc(${canvas.style.marginLeft} + ${i * wide}px)`;
  lid.append(top); canvas.parentElement!.append(lid);
  top.animate({ opacity: [1, 0] }, { duration: 200, easing: "ease-out", fill: "forwards" }).onfinish = () => lid.remove();
}
// Puts what is there already in its place, and says what is missing, first what is in view from left to right.
function place(): Missing[] {
  const { h, w, wide } = sizeOf(), { fps } = getState().whole, { left: view, seen } = getView(), missing: Missing[] = [];
  for (const { canvas, lane, left, right } of strips) {
    const from = Math.max(0, Math.floor((span[0] - left) / wide)), many = Math.max(0, Math.min(Math.ceil((right - left) / wide), Math.ceil((span[1] - left) / wide)) - from), was = have.get(canvas), page = scenesOf(getState().whole)[lane.scene].plate.dir;
    const last = Math.round((lane.to - lane.from) * fps) - 1, others = (was?.stills ?? []).filter((s) => s?.page === page && s.picture.height === h && s.picture.width === w) as Still[];
    const same = was?.from === from && canvas.width === many * w && canvas.height === h;
    if (!same) {   // it empties the canvas
      canvas.width = many * w; canvas.height = h;
      have.set(canvas, { from, stills: [] });
    }
    while (canvas.nextSibling) canvas.nextSibling.remove();   // still arriving: its place may be another one now
    canvas.style.width = `${many * wide}px`; canvas.style.marginLeft = `${from * wide}px`;
    for (let i = 0; i < many; i++) {   // each shows the moment in its middle
      const x = left + (from + i + 0.5) * wide, at = { scene: lane.scene, time: Math.min(Math.max(Math.floor((x / scale - lane.from) * fps + 1e-6), 0), last) / fps }, is = lookOf(at), key = `${w} ${is}`, there = kept.get(key), now = have.get(canvas)!.stills[i];
      if (there) { kept.delete(key); kept.set(key, there); }   // used last, dropped last
      if (now?.is === is) continue;
      if (there) { put(canvas, i, { is, time: at.time, page, picture: there }); continue; }
      const near = !now && others.length && others.reduce((a, b) => (Math.abs(b.time - at.time) < Math.abs(a.time - at.time) ? b : a));
      if (near) put(canvas, i, near);
      missing.push({ canvas, i, at, page, is, x });
    }
  }
  const out = (x: number) => Math.max(view - x, x - view - seen, 0);
  return missing.sort((a, b) => out(a.x) - out(b.x) || a.x - b.x);
}
// Draws what is missing. False: something came between.
async function pass() {
  const { h, w } = sizeOf(), missing = place();
  for (const { canvas, i, at, page, is } of missing) {
    if (!await film!.prepare(at, "still").then(() => true, () => false)) continue;   // the page is out of reach: the old one stays, the next change tries again
    if (filled) await idle();
    if (stale || !isAtRest()) return false;
    const seen = await film!.still(at, w, h, SAMPLES).catch(() => null), picture = new ImageData(w, h), { data } = picture;
    if (stale || !seen) return false;   // without one the graphics are gone
    for (let y = 0; y < h; y++) for (let k = 0, from = (h - 1 - y) * w * 4, to = y * w * 4; k < w * 4; k++) data[to + k] = seen[from + k];
    kept.set(`${w} ${is}`, picture);
    if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
    put(canvas, i, { is, time: at.time, page, picture }, true);
    drawn++;
  }
  return true;
}
whenAtRest(draw);
standIn(() => {
  const { scene, time } = getState(), strip = strips.find((s) => s.lane.scene === scene), there = ((strip && have.get(strip.canvas)?.stills) ?? []).filter((s) => s) as Still[];
  if (!there.length) return null;
  const { picture } = there.reduce((a, b) => (Math.abs(b.time - time) < Math.abs(a.time - time) ? b : a)), to = Object.assign(document.createElement("canvas"), { width: picture.width, height: picture.height });
  to.getContext("2d")!.putImageData(picture, 0, 0);
  return to;
});
(window as any).studio.stills = { get drawn() { return drawn; }, get due() { return stale || busy || !!document.querySelector(".strip i, .sweep"); } };   // read by the checks

export function Stills({ lanes, length, width }: { lanes: Lane[]; length: number; width: number }) {
  const row = useRef<HTMLDivElement>(null), pages = useStore((s) => s.data!.pages), background = useStore((s) => s.background), [from, to] = useSpan(width);
  useLayoutEffect(() => {
    if (!width || !film || getView().trimming) return;   // while an end is pulled the row stays as it was
    scale = width / length; span = [from, to];
    strips = [...row.current!.querySelectorAll<HTMLCanvasElement>(".strip > canvas")].map((canvas, i) => ({ canvas, lane: lanes[i], left: lanes[i].from * scale, right: lanes[i].to * scale }));
    stale = true;
    place();
    draw();
  }, [lanes, length, width, from, to, pages, background]);
  return <div className="stills" ref={row} aria-hidden="true">{lanes.map(({ id, from, to }) => <div key={id} className="strip" style={{ "--from": from / length, "--to": to / length } as CSSProperties}><canvas width="0" height="0" /></div>)}</div>;
}
