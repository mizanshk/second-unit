// When the clicks happen that were filmed on the page of each scene, and the other stops of the cursor there, for their row and for their sound.
import type { AnyShot, Scene, Shot } from "../../../engine/film.js";
import { isWithin, scenesOf } from "../../../engine/scenes.js";
import type { PageStep, State } from "../store";

const APART = 0.1;   // seconds between two steps, and from the last one to the end of what is filmed
export type Click = PageStep & { n: number; t: number; low: number; high: number; waits: boolean };   // n: which step of the page; t: its second of the scene; low, high: how far it can go, so that the steps keep their order

export function clicksIn({ data, waiting }: Pick<State, "data" | "waiting">, scene: Scene & { fps: number }): Click[] {
  const { plate, duration } = scene;
  const { steps = [], seconds: end = 0 } = data!.pages.find((p) => p.plate === plate.dir) ?? {}, times = waiting[plate.dir]?.times ?? steps.map((s) => s.at), from = plate.from ?? 0;
  return steps.flatMap((step, n) => {
    const others = steps.map((s, i) => ({ i, at: times[i], over: times[i] + (s.dur ?? 0), is: s.do })).filter((o) => o.i !== n && o.is !== "mark"), t = times[n] - from;
    const low = Math.max(from, ...others.filter((o) => o.i < n).map((o) => o.over + APART)), high = Math.min(end - APART, from + duration, ...others.filter((o) => o.i > n).map((o) => o.at - APART));
    return step.do !== "click" || !step.box || !isWithin(scene, t) ? [] : [{ ...step, n, t: Math.max(0, t), low: low - from, high: high - from, waits: times[n] !== step.at }];
  });
}
export const hasClicks = (s: State): boolean => (s.status === "ready" || s.status === "loading") && scenesOf(s.whole).some((scene) => s.data!.pages.some((p) => p.plate === scene.plate.dir && !!p.steps));
// Where it stops for anything else, such as to point at something. Not once more where it clicks next.
export function restsIn({ data }: Pick<State, "data">, scene: Scene & Pick<Shot, "fps" | "cursor">) {
  const from = scene.plate.from ?? 0;
  return scene.cursor?.hidden ? [] : (data!.pages.find((p) => p.plate === scene.plate.dir)?.mouse?.stops ?? []).flatMap((s, stop) => (s.joins || s.does === "click" || s.does === "leave" || !isWithin(scene, s.t - from) ? [] : [{ does: s.does, stop, t: Math.max(0, s.t - from) }]));
}

// In seconds of the film. It is asked for with every frame that plays, so it is only counted when something changed.
let known: { data: State["data"]; waiting: State["waiting"]; whole: AnyShot; times: number[] } | null = null;
export function clickTimes({ data, waiting, whole }: State): number[] {
  if (known?.data !== data || known.waiting !== waiting || known.whole !== whole) {
    let start = 0;
    const times = scenesOf(whole).flatMap((scene) => { const from = start; start += Math.round(scene.fps * scene.duration) / scene.fps; return clicksIn({ data, waiting }, scene).map((c) => from + c.t); });
    known = { data, waiting, whole, times };
  }
  return known.times;
}
