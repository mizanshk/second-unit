// What can be done to the scenes of a film: naming, splitting, copying, moving and deleting them. Each is one step to undo.
import * as cutting from "../../../engine/cut.js";
import type { AnyShot, Key, Scene } from "../../../engine/film.js";
import { withScenes } from "../../../engine/scenes.js";
import { frameOf, getState, idOf, momentNow, newKeys, pageNow, pause, rearrange, settle, undo, type State } from "../store";
import { tell } from "../tell";
import { toast } from "../Toasts";

const listOf = (whole: AnyShot): Scene[] => ("scenes" in whole ? whole.scenes : [whole]);
const { named } = cutting;

export function rename(i: number, name: string) {
  const { whole } = getState();
  rearrange(withScenes(whole, listOf(whole).map((s, n) => (n === i ? { ...s, name } : s))), momentNow(getState()));
}
// A key belongs to one scene. Those of a copy are its own, and so are those a cut has only just put there.
const own = (scene: Scene, all = true): Scene => { const its = (keys: Key[]) => keys.map((k) => (all || !idOf(k) ? newKeys([k])[0] : k)); return { ...scene, keys: its(scene.keys), ...(scene.cut && { cut: its(scene.cut) }) }; };
const withOwn = (whole: AnyShot, i: number) => withScenes(whole, listOf(whole).map((s, n) => (n === i ? own(s) : own(s, false))));
export function duplicate(i = getState().scene) {
  settle();
  rearrange(withOwn(cutting.duplicate(getState().whole, i), i + 1), { scene: i + 1, time: 0 }); tell("Scene duplicated");
}
// Two scenes that play as the one did, with the cut at the playhead. There is none to make where one is already.
export const canSplit = ({ shot, time }: State) => time > 1e-6 && time < shot.duration - 1e-6 && frameOf(shot, time) > 0;
export function split() {
  settle(); pause();
  const s = getState(), { whole, scene, shot, time } = s;
  if (!canSplit(s)) return;
  rearrange(withOwn(cutting.split(whole, scene, frameOf(shot, time), pageNow(s).marks), scene + 1), { scene: scene + 1, time: 0 }); tell("Scene split");
}
export function move(i: number, to: number) {   // to: where it stands afterwards
  settle();
  const { whole, scene, time } = getState(), places = [...listOf(whole).keys()];
  if (to === i || to < 0 || to >= places.length) return;
  rearrange(cutting.move(whole, i, to), { scene: places.toSpliced(i, 1).toSpliced(to, 0, i).indexOf(scene), time });
}
export function remove(i = getState().scene) {
  settle();
  const { whole, scene, time } = getState(), all = listOf(whole), gone = all[i];
  if (all.length < 2) return;
  rearrange(cutting.remove(whole, i), scene === i ? { scene: i, time: 0 } : { scene: scene > i ? scene - 1 : scene, time });
  const after = getState().whole;
  toast({ id: "scene", text: `${gone.name} deleted`, undo: () => {
    const { whole } = getState();
    if (whole === after) return undo();
    const now = named([...listOf(whole), gone]).slice(0, -1), at = Math.min(i, now.length);
    rearrange(withScenes(whole, now.toSpliced(at, 0, gone)), { scene: at, time: 0 });   // other edits came later: keep them
  } });
}
