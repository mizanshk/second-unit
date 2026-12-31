// Which view is open: through the lens, or out on the set. Kept out of the store, because it is not part of the film.
import { useSyncExternalStore } from "react";

let open = false;
const listeners = new Set<() => void>();
export const isSetOpen = () => open;
// Listeners hear of it before React draws, so the set can still take the lens picture at its full size.
export const onSwitch = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const useSetOpen = () => useSyncExternalStore(onSwitch, isSetOpen);
export function showSet(next: boolean) {
  if (next === open) return;
  open = next; waiting = null;
  for (const f of [...listeners]) f();
}

// On its way between the two. Heavy work for the lens picture waits for the end of it.
let turning = false, waiting: (() => void) | null = null;
export const isTurning = () => turning;
export const afterTurn = (f: () => void) => { if (turning) waiting = f; else f(); };
export function setTurning(now: boolean) {
  turning = now;
  if (!now) { waiting?.(); waiting = null; }
}

// What the keyboard and the buttons on the set can ask of it. The scene fills these in.
export type Side = "front" | "side" | "top" | "home";
export const ask = { fit: () => {}, from: (_: Side) => {} };

// How wide the lens picture is: all the room there is, or a corner of the set.
export const lensWidth = (w: number, h: number, ratio: number) => Math.floor(open ? Math.min(w * 0.28, h * 0.4 * ratio) : Math.min(w, h * ratio));
