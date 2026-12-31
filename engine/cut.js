// What can be done to the scenes of a film: cutting one shorter or making it longer at either end, splitting, copying,
// moving and deleting. Every function takes a shot and gives back another; nothing here knows the studio, so an agent's
// tool can use them as well. Places in a scene are whole frames of it.
//
// A cut never changes what is left: the page goes on from the same moment of what was filmed (plate.from), and the camera
// is where it was. The keys that fall outside are kept beside the others (path.js), and where the camera is at the cut
// there is a key on the way. That is why pulling an end out again brings back what was there.
import { angleOf } from "./angle.js";
import { allKeys, heldAt, poseOn, tracksOf } from "./path.js";
import { scenesOf, withScenes } from "./scenes.js";

const framesIn = ({ fps, duration }) => Math.round(fps * duration), fromIn = ({ fps, plate }) => Math.round((plate.from ?? 0) * fps);
const short = (t) => Math.ceil(t * 1e5 - 1e-3) / 1e5;   // as times are written: never a hair before the frame they name
const neat = (t) => { const r = Math.round(t * 1e5) / 1e5; return Math.abs(r - t) < 1e-10 ? r + 0 : t; };   // a key keeps its exact place, or the picture would be another by a hair
// marks: the named elements of the scene's page, as boxes in page px.
const heldIn = (shot, t, marks, without) => heldAt(shot, t, poseOn(tracksOf(shot, (ref) => { if (Array.isArray(ref)) return ref; const { x, y, w, h } = marks[ref]; return [x + w / 2, y + h / 2]; }, without), t, angleOf(shot)), without);
const alike = (a, b) => (Array.isArray(a) && Array.isArray(b) ? a.every((v, i) => alike(v, b[i])) : typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 2e-3 : a === b);

// A scene from one of its frames to another, the second not included. Below 0 and past its end it gets longer.
export function cut(shot, from, to, marks = {}) {
  const { fps, plate, duration } = shot, frames = framesIn(shot), begin = from / fps;
  if (!from && to === frames) return shot;
  // Where an end moves away from, a key that was only put there at the cut goes again.
  const needed = (k) => {
    if (!shot.cut || k.ease !== "pass" || !shot.keys.includes(k) || !((from && k.t < 1e-6) || (to !== frames && k.t > duration - 2e-5))) return true;
    const is = { roll: 0, ...k }, held = { roll: 0, ...heldIn(shot, k.t, marks, k) };
    return !Object.keys(held).every((v) => alike(held[v], is[v]));
  };
  const all = allKeys(shot).filter(needed).map((k) => ({ ...k, t: neat(k.t - begin) })), frameOf = (k) => Math.floor(k.t * fps + 1e-6), end = to === frames ? neat(duration - begin) : short((to - from) / fps);   // an end that stays where it is keeps its exact time, and so its last key
  const length = Math.max(end, ...all.map((k) => k.t).filter((t) => t < end + 1.1e-5));   // times are rounded, and a key at the very end is still in it
  const inside = all.filter((k) => frameOf(k) >= 0 && k.t <= length), outside = all.filter((k) => !inside.includes(k)), keys = [...inside], put = (t) => ({ t, ...heldIn(shot, begin + t, marks), ease: "pass" });
  if (from && outside.some((k) => k.t < 0) && !inside.some((k) => !frameOf(k))) keys.unshift(put(0));
  if (to !== frames && outside.some((k) => k.t > length) && !inside.some((k) => frameOf(k) >= to - from)) keys.push(put(length));
  const lost = ["at", "focus", "width", "yaw", "pitch", "fstop"].filter((v) => !keys.some((k) => k[v] !== undefined));   // only a key outside said so, and those here have to say it all
  if (lost.length) { const held = heldIn(shot, begin + keys[0].t, marks); keys[0] = { ...keys[0], ...Object.fromEntries(lost.map((v) => [v, held[v]])), ...(keys[0].roll === undefined && held.roll && { roll: held.roll }) }; }   // saying it all without a roll would make it level
  const { from: _, ...page } = plate, start = fromIn(shot) + from, { cut: __, ...rest } = shot;
  return { ...rest, plate: from ? { ...page, ...(start && { from: short(start / fps) }) } : plate, duration: length, keys, ...(outside.length && { cut: outside }) };
}

// How far each end can go: the lowest `from` and the highest `to`. There is nothing before the first frame of a page that
// moves. After its last one that picture stays, so a scene can always be made longer.
export const reach = (shot, moves = false) => [moves ? -Math.max(0, fromIn(shot)) : -Infinity, Infinity];

// ---------- the list of scenes ----------
const listOf = (film) => ("scenes" in film ? film.scenes : [film]);
export const free = (all, words, n) => (all.some((s) => s.name === `${words} ${n}`) ? free(all, words, n + 1) : `${words} ${n}`);
// The only scene of a film can be without a name. It gets one as soon as it is not alone.
export const named = (all) => all.map((s) => (s.name ? s : { ...s, name: free(all, "Scene", 1) }));
const nextTo = (all, i) => { const [, words, n = "1"] = /^(.*?)(?: (\d+))?$/.exec(all[i].name); return free(all, words, Number(n) + 1); };

export function split(film, i, frame, marks) {   // the second one starts with this frame of it
  const shot = scenesOf(film)[i], frames = framesIn(shot), all = named(listOf(film));
  if (!(frame > 0 && frame < frames)) return film;
  return withScenes(film, all.toSpliced(i, 1, { ...cut(shot, 0, frame, marks), name: all[i].name }, { ...cut(shot, frame, frames, marks), name: nextTo(all, i) }));
}
export function duplicate(film, i) {
  const all = named(listOf(film));
  return withScenes(film, all.toSpliced(i + 1, 0, { ...all[i], name: nextTo(all, i) }));
}
export function move(film, i, to) {   // to: where it stands afterwards
  const all = listOf(film);
  return withScenes(film, all.toSpliced(i, 1).toSpliced(to, 0, all[i]));
}
export const remove = (film, i) => withScenes(film, listOf(film).toSpliced(i, 1));

// A film with one more scene. after: the scene it comes behind, null for the first place; left out, it is the last. replace:
// the scene whose place it takes, with that one's camera when it is long enough for it. Both name a scene by { name, dir },
// since its number may be another by now. alone: what the only scene is called once it has company. marks: what has a name on
// the page of a plate folder, as boxes in page px. Gives { film, at }, its place in it, or null when the scene to replace is
// not there any more. Its page has the corners and the shadow of the one beside it.
export function placed(film, { name, ...scene }, { after, replace, alone } = {}, marks = () => ({})) {
  const all = listOf(film), place = (one) => { const i = one.name ? all.findIndex((s) => s.name === one.name) : -1; return i < 0 ? all.findIndex((s) => s.plate.dir === one.dir) : i; };
  const was = replace ? place(replace) : after ? place(after) : after === null ? 0 : -1, old = all.at(was), { cornerPx, shadow } = old.plate;
  if (replace && was < 0) return null;
  const at = replace ? was : after === null ? 0 : was < 0 ? all.length : was + 1, others = replace ? all.toSpliced(at, 1) : all;
  const called = !name ? (replace && old.name) || free(all, "Scene", all.length + 1) : others.some((s) => s.name === name) ? free(all, name, 2) : name, made = { ...scene, name: called, plate: { ...scene.plate, cornerPx, shadow } };
  if (replace && old.keys.at(-1).t <= scene.duration + 1e-6) {   // what it aims at and is gone stays where it was
    const there = marks(scene.plate.dir), before = marks(old.plate.dir), still = (ref) => { const b = typeof ref === "string" && !there[ref] && before[ref]; return b ? [b.x + b.w / 2, b.y + b.h / 2] : ref; };
    Object.assign(made, { keys: old.keys.map((k) => ({ ...k, ...(k.at && { at: still(k.at) }), ...(k.focus && { focus: still(k.focus) }) })), ...(old.pageAngle !== undefined && { pageAngle: old.pageAngle }), ...(old.light && { light: old.light }) });
  }
  const company = others.map((s) => (s.name || !alone || alone === called ? s : { ...s, name: alone })), list = company.toSpliced(at, 0, made);
  return { film: withScenes(film, list.length > 1 ? named(list) : name || old.name ? list : [{ ...made, name: undefined }]), at };
}
