// The elements of the page: which one is under the pointer, and what stands in the shot for it. An element with a mark
// goes in by the mark's name. Any other goes in as the point in its middle, which every reader of a shot knows, and is
// recognised by that point again. A group is so only while it is remembered that it was picked: its middle can be any
// point of the page.
import type { Box, Point, Ref } from "../../engine/film.js";
import { refName } from "./format";
import { away } from "./hands";
import { isSetOpen } from "./set/open";
import { film } from "./stage";
import { getState, momentNow, pageNow, poseNow, set } from "./store";

// As engine/capture/elements.mjs lists them, from the back to the front, and the name of its mark if it has one.
export type Listed = Box & { name: string; full?: string; html?: string; component?: string; parent: number; solid?: true; group?: true };
export type Elem = Listed & { mark?: string };

export const size = (b: Box) => b.w * b.h, tenth = (v: number) => Math.round(v * 10) / 10;
const holds = (b: Box, [x, y]: Point) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
export const covers = (a: Box, b: Box) => size(a) > size(b) && a.x <= b.x + 1 && a.y <= b.y + 1 && a.x + a.w >= b.x + b.w - 1 && a.y + a.h >= b.y + b.h - 1;
export const middleOf = ({ x, y, w, h }: Box): Point => [tenth(x + w / 2), tenth(y + h / 2)];
export const boxOf = ([ax, ay]: Point, [bx, by]: Point): Box => ({ x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) });

let from: unknown = null, list: Elem[] = [], middles = new Map<string, Elem>();
export function elements(): Elem[] {
  const { elements: listed, marks } = pageNow(getState());
  if (listed === from) return list;
  from = listed;
  list = listed.map((e) => ({ ...e }));
  for (const [mark, box] of Object.entries(marks)) {   // one that is not in the list stands in front, inside the smallest that covers it
    const own = list.find((e) => !e.mark && (["x", "y", "w", "h"] as const).every((k) => Math.abs(e[k] - box[k]) < 1));
    if (own) own.mark = mark; else list.push({ ...box, name: mark, mark, parent: -1 });
  }
  for (const e of list.slice(listed.length)) e.parent = list.reduce((least, b, i) => (covers(b, e) && (least < 0 || size(b) < size(list[least])) ? i : least), -1);
  middles = new Map(list.filter((e) => !e.group).sort((a, b) => size(b) - size(a)).map((e) => [String(middleOf(e)), e]));
  return list;
}

// What shows at a point of the page: the smallest element there, down to the first one that hides the rest. Null on bare page.
export function elementAt(at: Point): number | null {
  const all = elements();
  let found: number | null = null;
  for (let i = all.length - 1; i >= 0; i--) {
    if (all[i].group || !holds(all[i], at)) continue;
    if (found === null || size(all[i]) < size(all[found])) found = i;
    if (all[i].solid) break;
  }
  return found;
}
export const refOf = (e: Elem): Ref => { if (e.mark) return e.mark; const at = middleOf(e); middles.set(String(at), e); return at; };
// What a point of the page stands for: the element there or, on bare page, the point itself.
export const refAt = (at: Point): Ref => { const i = elementAt(at); return i === null ? at.map(tenth) as Point : refOf(elements()[i]); };
// And back: the element an aim or a focus is on, and what to call it.
export const elementOf = (ref: Ref): Elem | undefined => { const all = elements(); return typeof ref === "string" ? all.find((e) => e.mark === ref) : middles.get(String(ref.map(tenth))); };
export const callIt = (ref: Ref) => { const e = elementOf(ref); return e ? e.name : refName(ref); };
// What the page's code calls it: "span.tag in Badge". Nothing where the film doesn't have it.
export const codeOf = ({ html, component }: { html?: string; component?: string }) => [html, component && `in ${component}`].filter(Boolean).join(" ");
export const callItWhole = (ref: Ref) => elementOf(ref)?.full ?? callIt(ref);   // where there is room for more

// ---------- which one is lit while picking ----------
// The smallest one under the pointer. From there the arrow keys and the scroll go out to the one around it, and back in.
// While annotating, the page itself can be lit too: on bare page, and as the last step out.
export const PAGE = -1;
const pageBox = (): Elem => { const [w, h] = getState().shot.plate.page; return { name: "The whole page", x: 0, y: 0, w, h, parent: PAGE }; };
export const litAt = (i: number) => (i === PAGE ? pageBox() : elements()[i]);
const LOOSE = 16;   // px the pointer may stray before a wider choice is dropped
let leaf: number | null = null, widened: Point | null = null, last: Point | null = null;

export function pointAt(spot: Point | null, page: Point | null) {
  const { hover } = getState(), now = page && (elementAt(page) ?? (getState().pick ? null : PAGE));
  last = spot;
  if (hover !== null && now === leaf && !widened) return;
  if (widened && spot && now !== null && away(widened, spot) < LOOSE && outFrom(now).includes(hover!)) { leaf = now; return; }
  leaf = now; widened = null;
  if (now !== hover) set({ hover: now });
}
const outFrom = (i: number) => { const line = []; for (let n = i; n >= 0; n = elements()[n].parent) line.push(n); return getState().pick ? line : [...line, PAGE]; };   // the element and all around it
export function walk(way: "out" | "in" | "next" | "back", deeper = true) {
  const all = elements(), { hover, pick, view: [w, h] } = getState(), now = momentNow(getState());
  if (!all.length) return;
  const seen = (i: number) => { const p = isSetOpen() ? null : film!.project(middleOf(all[i]), now); return isSetOpen() || !!p && p[0] >= 0 && p[1] >= 0 && p[0] <= w && p[1] <= h; };
  const light = (i: number) => { leaf = i; set({ hover: i }); };
  if (hover === null) { const now = pick && elementOf(poseNow(getState())[pick]); return light(now ? all.indexOf(now) : Math.max(0, all.findIndex((e, i) => !e.group && seen(i)))); }
  const inside = (parent: number) => all.flatMap((e, i) => (e.parent === parent && (i === hover || seen(i)) ? [i] : []));
  if (hover === PAGE && way !== "in") return;
  if (way === "next" || way === "back") { const row = inside(all[hover].parent); return light(row.at((row.indexOf(hover) + (way === "next" ? 1 : -1)) % row.length)!); }
  const line = outFrom(leaf ?? hover), i = line.indexOf(hover);
  if (way === "out") { const [, around] = outFrom(hover); if (around !== undefined) { widened = last; set({ hover: around }); } }
  else if (i > 0) set({ hover: line[i - 1] });
  else if (deeper && inside(hover).length) light(inside(hover)[0]);
}
// The first bit of a scroll is one step at once, so a wheel's notch is a step. After that it takes a stretch for each.
let gone = 0, heard = -Infinity, first = true;
export function climb(e: WheelEvent) {
  if (e.timeStamp - heard > 200) { gone = 0; first = true; }
  heard = e.timeStamp; gone += e.deltaY;
  if (Math.abs(gone) < (first ? 4 : 60)) return;
  walk(gone < 0 ? "out" : "in", false);
  gone = 0; first = false;
}

// The outline of a box on the page as it lies in the picture, cut off where it passes behind the camera. That of the whole
// page has the page's round corners. Where the page goes on beyond the picture it runs around the outside of the picture, where
// it shows on a page of any colour and leaves nothing out.
export function outlineOf(box: Box): Point[] {
  const { shot: { plate: { cornerPx } }, view } = getState();
  if (!isPage(box)) return laid(rounded(box, 0));
  return cut(laid(rounded(box, cornerPx)), rounded({ x: -AROUND, y: -AROUND, w: view[0] + 2 * AROUND, h: view[1] + 2 * AROUND }, 10 + AROUND));
}
const AROUND = 1;   // px from the picture’s edge to the middle of the line, which is 2 wide
export const isPage = ({ x, y, w, h }: Box) => { const { page } = getState().shot.plate; return !x && !y && w === page[0] && h === page[1]; };
const rounded = ({ x, y, w, h }: Box, r: number): Point[] => !r ? [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] : ([[x + r, y + r], [x + w - r, y + r], [x + w - r, y + h - r], [x + r, y + h - r]] as Point[])
  .flatMap(([cx, cy], i) => Array.from({ length: 9 }, (_, k): Point => { const a = (i - 2 + k / 8) * Math.PI / 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; }));
// What of a shape lies in another one. Both go clockwise, and the other has no dents.
const cut = (shape: Point[], by: Point[]) => by.reduce((left, b, i) => {
  const a = by.at(i - 1)!, inside = ([x, y]: Point) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
  return left.flatMap((p, k): Point[] => {
    const q = left.at(k - 1)!, here = inside(p), there = inside(q), part = there / (there - here), stays = here >= 0 ? [p] : [];
    return here >= 0 === there >= 0 ? stays : [[q[0] + (p[0] - q[0]) * part, q[1] + (p[1] - q[1]) * part], ...stays];
  });
}, shape);
function laid(corners: Point[]): Point[] {
  const now = momentNow(getState()), at = corners.map((c) => film!.project(c, now));
  const edge = (a: Point, b: Point) => {   // the last point in front of it on the way from a, which is, to b, which is not
    let near = a, far = b;
    for (let i = 0; i < 14; i++) { const half: Point = [(near[0] + far[0]) / 2, (near[1] + far[1]) / 2]; if (film!.project(half, now)) near = half; else far = half; }
    return film!.project(near, now)!;
  };
  return corners.flatMap((c, i) => {
    const k = (i + 1) % corners.length, own = at[i] ? [at[i]!] : [];
    return !at[i] === !at[k] ? own : [...own, at[i] ? edge(c, corners[k]) : edge(corners[k], c)];
  });
}
