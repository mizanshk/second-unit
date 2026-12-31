// Putting the cursor somewhere by hand. It is always one of its stops that goes elsewhere, such as a click: they are the
// keyframes on its row, and between two of them it is on its way (engine/cursor.js).
import type { Point } from "../../../engine/film.js";
import { isAt, stopAt } from "../../../engine/cursor.js";
import { scenesOf } from "../../../engine/scenes.js";
import { deleteKey, edit, getState, keyNow, pageIn, set, type State } from "../store";

export const hasCursor = (s: State): boolean => (s.status === "ready" || s.status === "loading") && scenesOf(s.whole).some((scene) => !!pageIn(s, scene.plate.dir)?.mouse);
export const mouseHere = (s: State) => pageIn(s, s.shot.plate.dir)?.mouse;
export const filmedNow = (s: State) => s.time + (s.shot.plate.from ?? 0);
export const placeOf = (s: State, n: number) => s.shot.cursorKeys?.findLast((k) => stopAt(mouseHere(s)!, k.filmed).n === n)?.at;   // where a person has put it for this stop

// at: nothing puts it back where it was filmed.
export function putCursor(n: number, at?: Point) {
  const { shot } = getState(), mouse = mouseHere(getState())!, keys = [...(shot.cursorKeys ?? []).filter((k) => stopAt(mouse, k.filmed).n !== n), ...(at ? [{ filmed: mouse.stops[n].t, at }] : [])];
  edit(["cursorKeys"], keys.length ? keys.sort((a, b) => a.filmed - b.filmed) : undefined);
  set({ onCursor: n });   // its mark stays lit until the playhead goes on
}

// The stop that Delete puts back: the one last taken hold of, or the one at the playhead when the camera has no key there.
export function movedNow(s: State): number | null {
  const mouse = mouseHere(s);
  if (!mouse || s.playing || s.shot.cursor?.hidden) return null;
  const n = s.onCursor ?? (keyNow(s) < 0 ? mouse.stops.findIndex((stop) => !stop.joins && isAt(stop.t, filmedNow(s), s.shot.fps)) : -1);
  return n >= 0 && placeOf(s, n) ? n : null;
}
export const deleteHere = () => { const n = movedNow(getState()); if (n === null) deleteKey(); else putCursor(n); };
