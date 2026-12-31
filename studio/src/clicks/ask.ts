// A click that was pulled further than what was filmed allows, while its site isn't running. An agent can start the site and
// move the click then, so an annotation about it is begun for the person.
import { scenesOf } from "../../../engine/scenes.js";
import { seconds } from "../format";
import { begin } from "../notes/noting";
import { getState, pageIn } from "../store";
import { clicksIn } from "./times";

export function askToMove(dir: string, times: number[]) {
  const s = getState(), { steps } = pageIn(s, dir)!, by = (n: number) => times[n] - steps![n].at;
  const places = scenesOf(s.whole).flatMap((shot, scene) => (shot.plate.dir === dir ? clicksIn(s, shot).filter((c) => by(c.n)).map((click) => ({ scene, click })) : [])), it = places.find((p) => p.scene === s.scene) ?? places[0];
  if (!it) return;   // its scene is gone by now
  const { scene, click: { t: time, n, words = "Click", box } } = it, [x, y, w, h] = box!;
  begin({ scene, time }, { words, x, y, w, h }, `Move this click ${seconds(Math.abs(by(n)))} ${by(n) > 0 ? "later" : "earlier"}.`, "To move this click that far, the page has to be recorded again, and its site isn’t running. Your agent can do that.");
}
