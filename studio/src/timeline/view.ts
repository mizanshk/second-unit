// What part of the film the timeline shows and how large, and what a hand is doing to it right now. The film knows nothing of this.
import { useSyncExternalStore } from "react";
import type { AnyShot } from "../../../engine/film.js";
import { scenesOf } from "../../../engine/scenes.js";
import { beatNear } from "../music/song";
import { getState, isDragging, lengthOf, startNow, startOf, subscribe } from "../store";

const BEFORE = 32, AFTER = 38, STILL = 46 * 16 / 9;   // px: the room beside the film, for what stands on its ends, and how wide a still is
const STEP = 1.5, ROOM = 48, EDGE = 28;   // one press of a zoom button; px: how far from the sides the playhead is kept, and how close to one a hand takes the view along
const SPARE = 0.2, LEAST = 48, SHORT = 0.4;   // how much of the row is left free after a film that fits; px of it there have to be; and how much of the row a film takes at least

// scale: px for a second, or null when the whole film fits. wide: px there are for it then. left, seen: the px of the film
// in view. line: seconds of the film where something has just caught.
type View = { scale: number | null; wide: number; left: number; seen: number; line: number | null; trimming: Trimming | null; moving: Moving | null; room: [number, number]; slot: number; spare: number };   // spare: px after the film to pull its end into; room: px beside the film that are only there while an end is pulled out; slot: px after it for a scene that is being filmed
export type Trimming = { edge: "start" | "end"; scene: number; whole: AnyShot; by: number; give: number };   // whole: the film as it was before; by: frames; give: px pulled past the limit
export type Moving = { scene: number; x: number; to: number };   // a scene being dragged along the row: x: px of the film under the pointer; to: the cut it would go to
let view: View = { scale: null, wide: 0, left: 0, seen: 0, line: null, trimming: null, moving: null, room: [0, 0], slot: 0, spare: 0 };
const told = new Set<() => void>();
const put = (patch: Partial<View>) => { if (!Object.entries(patch).some(([k, v]) => view[k as keyof View] !== v)) return; view = { ...view, ...patch }; for (const f of [...told]) f(); };
export const getView = () => view;
export const useView = <T,>(select: (v: View) => T): T => useSyncExternalStore((f) => { told.add(f); return () => { told.delete(f); }; }, () => select(view));
export const catchAt = (line: number | null) => put({ line });
export const setMoving = (moving: Moving | null) => put({ moving });

// While an end is pulled everything keeps its place, as the film was before.
export const wholeNow = () => view.trimming?.whole ?? getState().whole;
const fitted = () => view.wide / lengthOf(wholeNow()), closest = () => Math.max(fitted(), STILL * getState().whole.fps);   // one frame to a still
export const scaleNow = () => (view.scale === null ? fitted() : Math.max(view.scale, fitted()));
export const widthOf = ({ scale, wide }: Pick<View, "scale" | "wide">, length: number) => (scale === null ? wide : Math.max(wide, scale * length));

// ---------- the part in view ----------
// With the whole film in view there is room after it. The film grows into that when a scene is added or pulled longer, as
// large as it was, and is drawn anew only once the room runs out or it has become too short. second: px for a second until now.
function spread(second = 0, slot = view.slot): Pick<View, "wide" | "spare"> {
  const all = Math.max(0, area!.clientWidth - BEFORE - AFTER - slot), as = Math.round(second * lengthOf(getState().whole));
  const wide = as >= all * SHORT && as <= all - LEAST ? as : Math.max(0, Math.round(Math.min(all * (1 - SPARE), all - LEAST)));
  return { wide, spare: all - wide };
}
let area: HTMLElement | null = null, plot: HTMLElement | null = null, moved = false, hand = false;   // moved: the film has yet to be drawn at the size and place it has in `view`; hand: a button is down on it
export function watch(el: HTMLElement) {
  area = el; plot = el.querySelector(".plot");
  const look = () => {
    const left = el.scrollLeft - plot!.offsetLeft;   // rounded to a px, which would add up over a pinch
    if (!moved) put({ ...(el.clientWidth !== view.seen && spread()), seen: el.clientWidth, left: Math.abs(left - view.left) < 1 ? view.left : left });
  };
  const size = new ResizeObserver(look), off = new AbortController(), { signal } = off;
  size.observe(el); look();
  el.addEventListener("scroll", look, { signal });
  el.addEventListener("pointerdown", () => { hand = true; }, { signal });
  for (const over of ["pointerup", "pointercancel", "blur"]) window.addEventListener(over, () => { hand = false; }, { signal });
  // A pinch, or a scroll with Cmd, makes it larger where the pointer is. A plain scroll goes along the film, whichever way it is made.
  el.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) zoomTo(scaleNow() * Math.exp(-(e.deltaY || e.deltaX) * (e.ctrlKey ? 0.01 : 0.004)), timeAt(e.clientX));
    else el.scrollLeft += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode ? 16 : 1);
  }, { passive: false, signal });
  return () => { size.disconnect(); off.abort(); area = null; };
}
export const settleView = () => { if (moved && area) area.scrollLeft = view.left + plot!.offsetLeft; moved = false; };   // once it has been drawn
export const plotLeft = () => plot!.getBoundingClientRect().left;
// Where a hand is on the film, in px. Beyond the sides of the part in view it holds on at the edge.
export function handAt({ clientX }: { clientX: number }) {
  const { left, right } = area!.getBoundingClientRect();
  return (view.scale === null ? clientX : Math.min(Math.max(clientX, left + 14), right - 14)) - plotLeft();
}
const timeAt = (clientX: number) => (clientX - area!.getBoundingClientRect().left + view.left) / scaleNow();
const playhead = () => startNow(getState()) + getState().time;

export function zoomTo(scale: number, time?: number) {   // time: the moment that stays where it is, else the playhead
  if (!area || view.trimming) return;
  const was = scaleNow(), next = Math.min(Math.max(scale, fitted()), closest()), at = time ?? playhead();
  if (Math.abs(next / was - 1) < 1e-6) return;
  let x = at * was - view.left;
  if (time === undefined && (x < 0 || x > view.seen)) x = view.seen / 2;   // it is out of view: bring it to the middle
  moved = true;
  put({ scale: next <= fitted() * 1.001 ? null : next, left: Math.max(-BEFORE, Math.min(at * next - x, next * lengthOf(wholeNow()) + AFTER + view.slot + view.spare - view.seen)) });
}
export const zoomBy = (way: 1 | -1) => zoomTo(scaleNow() * STEP ** way);
export const fit = () => { if (view.scale !== null) { moved = true; put({ scale: null, left: -BEFORE }); } };
// How close it is, 0 to 1, in equal steps for equal distances.
export const closeness = () => { const near = closest() / fitted(); return near > 1.001 ? Math.log(scaleNow() / fitted()) / Math.log(near) : 0; };
export const zoomAt = (u: number) => zoomTo(fitted() * (closest() / fitted()) ** u);

// The playhead stays in view: page by page while the film plays, else only as far as it takes.
function keepUp() {
  if (!area || view.scale === null || view.trimming || hand) return;
  const x = playhead() * scaleNow() - view.left, { playing } = getState();
  if (x >= (playing ? 0 : ROOM) && x <= view.seen - (playing ? 8 : ROOM)) return;
  area.scrollLeft += playing || x < -view.seen || x > 2 * view.seen ? x - ROOM : x < ROOM ? x - ROOM : x - view.seen + ROOM;
}
export const settleOn = () => { settleView(); hand = false; keepUp(); };   // after a drag that left the playhead somewhere else
subscribe((s, before) => { if (s.status === "ready" && (s.time !== before.time || s.scene !== before.scene)) keepUp(); });

subscribe((s, before) => {
  if (!area || view.trimming || s.whole === before.whole || s.status !== "ready" || before.status !== "ready") return;
  const was = lengthOf(before.whole);
  if (lengthOf(s.whole) !== was) put(spread(view.wide / was));
});

// A scene that is being filmed gets a place after the last one. What is over in a moment gets none, and nothing moves under a hand.
const SLOT = 176, SOON = 300, MOVES = 100;   // px; ms
let slotting = 0;
function makePlace() {
  const { coming } = getState();
  if (!!coming === !!view.slot || !area) return;
  if (hand || isDragging()) { slotting = window.setTimeout(makePlace, MOVES); return; }
  const slot = coming ? Math.min(SLOT, Math.round(area.clientWidth * 0.3)) : 0;
  put({ slot, ...spread(fitted(), slot) });
}
subscribe((s, before) => {
  if (!!s.coming === !!before.coming) return;
  clearTimeout(slotting);
  if (s.coming) slotting = window.setTimeout(makePlace, SOON); else makePlace();
});

// A hand that comes near a side takes the view along, for as long as it stays there. again: the same move, now that the film has gone on under it.
let taking = 0;
export function takeAlong({ clientX }: { clientX: number }, again: () => void) {
  cancelAnimationFrame(taking); taking = 0;
  if (!area || view.scale === null) return;
  const { left, right } = area.getBoundingClientRect(), over = Math.min(0, clientX - left - EDGE) || Math.max(0, clientX - right + EDGE);
  if (!over) return;
  taking = requestAnimationFrame(() => {
    const was = area?.scrollLeft;
    if (area) area.scrollLeft += Math.sign(over) * Math.min(24, 1 + Math.abs(over) * 0.3);
    taking = 0;
    if (area && area.scrollLeft !== was) again();
  });
}
export const letGo = () => { cancelAnimationFrame(taking); taking = 0; catchAt(null); };

// ---------- an end being pulled ----------
// The film keeps its size and its place until the hand lets go. There is room beside it for what is pulled out, as far as
// it can go but at most a few times what is in view.
let fits = false;
export function beginTrimming(edge: Trimming["edge"], scene: number, [low, high]: [number, number]) {
  const { whole } = getState(), scale = scaleNow(), from = startOf(whole, scene), most = 3 * view.seen, px = (frames: number) => Math.min(most, frames / whole.fps * scale);
  const room: [number, number] = edge === "start" ? [Math.max(0, px(-low) - from * scale), 0] : [0, Math.max(0, px(high) - (lengthOf(whole) - from - scenesOf(whole)[scene].duration) * scale)];
  fits = view.scale === null; moved = true;
  put({ trimming: { edge, scene, whole, by: 0, give: 0 }, scale, room });
}
export const setTrimming = (by: number, give: number) => { if (view.trimming) put({ trimming: { ...view.trimming, by, give } }); };
export function endTrimming() {
  moved = true;
  put({ trimming: null, room: [0, 0], ...spread(fitted()), ...(fits && { scale: null, left: -BEFORE }) });
}

// What has to be drawn: the part in view and as much again beside it, in px of the film. It stays the same for a while when the film is scrolled.
export function useSpan(width: number): [number, number] {
  const seen = useView((v) => v.seen), page = useView((v) => (v.seen ? Math.floor(v.left / v.seen) : 0));
  return [Math.max(-BEFORE, (page - 0.5) * seen), Math.min(width + AFTER, (page + 2.5) * seen)];
}

// ---------- where things catch ----------
// The nearest place something can be put to, within `reach` px: a key, a cut, a beat, or where the playhead was. Seconds of
// the film. A beat takes at most a quarter of the way to the next one, so there is always room between two.
export function near(t: number, { reach = 5, keys = true, cuts = true, beats = true, also = [] as number[], not = (_: number): boolean => false } = {}): number | null {
  const whole = wholeNow(), all = scenesOf(whole), scale = scaleNow(), { music } = whole, beat = beats ? beatNear(whole, t) : null;
  const places = [...also, ...all.flatMap((s, i) => { const from = startOf(whole, i); return [...(cuts ? [from, from + s.duration] : []), ...(keys ? s.keys.map((k) => from + k.t) : [])]; })].filter((p) => !not(p)).map((p) => ({ p, reach }));
  if (beat !== null) places.push({ p: beat - music!.start + (music!.at ?? 0), reach: Math.min(reach, 60 / music!.bpm! / 4 * scale) });
  return places.filter(({ p, reach }) => Math.abs(p - t) * scale <= reach).reduce<number | null>((best, { p }) => (best === null || Math.abs(p - t) < Math.abs(best - t) - 1e-9 ? p : best), null);
}
