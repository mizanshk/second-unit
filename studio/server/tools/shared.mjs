// What the tools share. The desk is what they work on: `film` (its folder), `page.ask` (the open page, or what stands in for
// it), `takes`, `keep` and `title` for the film, `studio` for all films, and `agent`, `project`, `last` and `signal` for who
// asks (mcp.mjs).
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { scenesOf } from "../../../engine/scenes.js";
import { changed, inScene, together } from "../change.mjs";
import { fault, problemIn } from "../film.mjs";

// reads: it changes nothing. site: it opens a web page, "acts" when it also clicks and types there.
export const tool = (name, title, description, properties = {}, required = [], reads = true, site) => ({ name, title, description, inputSchema: { type: "object", properties, required, additionalProperties: false }, annotations: { title, readOnlyHint: reads, destructiveHint: site === "acts", openWorldHint: !!site } });
export const say = (what) => [{ type: "text", text: typeof what === "string" ? what : JSON.stringify(what) }];
export const round = (v, places = 3) => Number(v.toFixed(places));

export const number = { type: "number" }, take = { type: "integer", description: "The take with this number, instead of the one that is open." };
export const change = { type: "object", description: `What is different, laid out as in the shot. Give only what changes: {"duration": 6, "lens": {"shutter": 90}}. "keys" is replaced as a whole, so give every key, also the ones that stay. In a video with several scenes give "scenes" with one entry for each, {} for one that stays: {"scenes": [{}, {"name": "Checkout", "duration": 3}]}. Beside it, "order": [2, 1, 3] puts the scenes in another order and "remove": [3] takes some out, both by the numbers they had when you read them. "pageAngle" belongs to a scene and leans its page back, from 90, upright, which it is when the shot doesn’t say, to 0, flat on the ground. The camera stays where it is: yaw goes round the page, pitch is its height over the horizon. "light" belongs to a scene as well and says where the spotlight, whose strength is "look.falloff", stands: {"at": [x, y], "size": 360}, both in px of the page, the size from side to side. It follows the focus while there is no "at"; null takes it out. "shape": "9:16" (or "16:9", "1:1", "4:5") changes the shape of the picture. Of a song that is there, "music" holds start, at (seconds into the video where it comes in), volume, fadeIn and fadeOut. "clicks": {"sound": "soft", "volume": 0.5} lets the clicks that were filmed on the pages be heard, "soft" or "crisp", with or without a song; null makes them silent again. A mouse cursor shows on the pages by itself, where the mouse was while they were filmed, so it stands on each thing as it is clicked: "cursor": {"size": 32} is how many px of the page it is tall, {"hidden": true} takes it away. "cursorKeys" belongs to a scene and puts it elsewhere for one of its clicks, [{"filmed": 2.4, "at": [506, 190]}], "filmed" being the second of that click in the scene plus its "plate.from". It is given whole, and null puts it back on what is clicked.` };
export const scene = { type: "integer", description: "In a video with several scenes: which one, counted from 1. Times are seconds into that scene. Left out, it is the scene at the playhead." };

// An address as an agent gives it. One like "." or "./card.html" is meant in the project's folder.
export function addressIn(project, address, what = "address") {
  if (typeof address !== "string") throw fault(422, `"${what}" is text`);
  if (!/^\.{1,2}(\/|$)/.test(address.trim())) return address;
  if (!project) throw fault(422, "this session has no project folder. Give the whole path");
  return resolve(project, address.trim());
}
export const HOW = ({ command, first }, folder) => (first ? `its packages aren’t installed: "${first}" has to come first, then "${command}", both in ${folder}` : `"${command}" in ${folder} starts it`);

export async function takeOf({ takes }, n) {
  const from = (await takes.list()).find((t) => t.n === n);
  if (!from?.shot) throw fault(404, `there is no take ${n} that can be used`);
  return from.shot;
}
// The shot a change makes of a take or, without n, of the open one. What the person did there since the agent read it is
// kept. `stays`: what both changed, and what it is now; `more`: whether the person changed anything else; `told`: the shot as
// the agent knows it from here on.
export async function proposed({ film, takes, agent }, change, n, on) {
  const seen = (n === undefined || n === on.take) && agent.seen.get(film);   // { take, shot }, as it was read
  if (seen === undefined) throw fault(409, "read the shot first, so that nothing the person did gets lost");
  if (seen && seen.take !== on.take) throw fault(409, `take ${on.take} is open by now, and what you read was take ${seen.take}. Read the shot again`);
  const from = seen ? seen.shot : await takeOf({ takes }, n), now = seen ? on.shot : from;
  const { shot: wanted, ...moves } = changed(from, change), problem = await problemIn(film, wanted), late = lateIn(wanted, from);
  if (problem) throw fault(422, problem);
  if (late) throw fault(422, `${late}. Change "duration" too`);
  const { shot, stays } = together(from, wanted, now, moves), told = together(from, wanted, from, moves).shot, more = !isDeepStrictEqual(from, now);
  if (isDeepStrictEqual(told, from)) throw fault(422, "nothing is different from the shot it starts from");
  if (isDeepStrictEqual(shot, now)) throw fault(409, stays.length ? `nothing was changed: the person has changed the same since you read it, and theirs stays. ${wordsOf(stays)}. Ask them before you change it again` : "the person has made the same change meanwhile");
  const between = more && (await problemIn(film, shot) ?? lateIn(shot, now));
  if (between) throw fault(409, `together with what the person has changed since you read it, ${between}. Read it again`);
  return { shot, told, stays, more };
}
const wordsOf = (stays) => stays.map(({ where, now }) => `${where} is ${typeof now === "string" ? now : JSON.stringify(now)}`).join("; ");
// What an answer adds when the person was at it, too.
export const besides = ({ stays, more }) => (stays.length ? { stays_as_the_person_has_it: stays, next: "Read the shot again before you change more." } : more ? { note: "The person has changed other things since you read it. They are kept." } : {});
// A key after the end that wasn't there before.
function lateIn(shot, before) {
  for (const [i, { keys, duration }] of scenesOf(shot).entries()) {
    const late = keys.findIndex((k) => k.t > duration + 1e-6);
    if (late >= 0 && !scenesOf(before).some((was) => isDeepStrictEqual(was.keys, keys) && was.duration === duration)) return `${shot.scenes ? inScene(i) : ""}key ${late + 1} comes after the end${shot.scenes ? "" : " of the shot"}`;
  }
  return null;
}

// Which scene is meant, counted from 0.
export function sceneOf(n, shot, on) {
  const count = scenesOf(shot).length;
  if (n === undefined) return Math.min(on.scene ?? 0, count - 1);
  if (!Number.isInteger(n) || n < 1 || n > count) throw fault(422, count > 1 ? `"scene" goes from 1 to ${count}` : "this video has only one scene");
  return n - 1;
}
export const onFrame = (time, { fps, duration }) => { if (typeof time !== "number" || !Number.isFinite(time)) throw fault(422, "a time is a number of seconds"); return Math.min(Math.max(Math.floor(time * fps + 1e-6), 0), Math.round(fps * duration) - 1); };
