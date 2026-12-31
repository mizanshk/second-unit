// What an agent may change in a shot, and how that comes together with what the person has changed since the agent read it.
import { isDeepStrictEqual as same } from "node:util";
import { angleOf, rangesAt } from "../../engine/angle.js";
import { CLICK_SOUNDS, CLICK_VOLUME } from "../../engine/clicks.js";
import { CURSORS } from "../../engine/cursor.js";
import { tipped } from "../../engine/path.js";
import { OWN, scenesOf, withScenes } from "../../engine/scenes.js";
import { SIZES } from "../../engine/surface.js";
import { fault } from "./film.mjs";
import { shapeSize } from "./render.mjs";

// ---------- what a change may hold ----------
// The side panel's own ranges. The page that is filmed and the frame rate are not an agent's to change, and of the picture
// only its shape.
export const colour = "a colour", KEY = { t: null, at: "a place", focus: "a place", width: [300, 2400], yaw: [-180, 180], pitch: [-45, 90], roll: [-90, 90], fstop: [1.2, 16], ease: "an ease" };   // yaw and pitch: over all page angles. For one of them, rangesAt()
export const SHARED = {
  lens: { focal: [24, 200], shutter: [0, 360], samples: [16, 256], apodize: [0, 1] }, field: { center: colour, edge: colour, distance: [0, 2000], brightness: [0, 2], zoom: [1, 4], offset: "a pair" }, look: { vignette: [0, 0.5], grain: [0, 0.05], falloff: [0, 1] },
  music: { start: [0, 3600], at: [0, 3600], volume: [0, 1], fadeIn: [0, 60], fadeOut: [0, 60] }, clicks: { sound: "a click", volume: [0, 1] }, cursor: { size: CURSORS, hidden: "only true" },
};
export const SCENE = { duration: [0.5, 60], pageAngle: [0, 90], light: { at: "a pair", size: SIZES }, keys: "a list", cursorKeys: "a list", plate: { from: [0, 3600], cornerPx: [0, 48], shadow: { opacity: [0, 1], sigmaPx: [0, 120], offsetPx: "a pair", color: colour } } };
const ADDED = ["lens.apodize", "look.falloff", "pageAngle", "light", "light.at", "light.size", "plate.from", "music.at", "music.fadeIn", "clicks", "clicks.sound", "clicks.volume", "cursor", "cursor.size", "cursor.hidden", "cursorKeys"];   // a shot can be without these; whatever else is not there can't be changed
const CLICKS = { sound: "soft", volume: CLICK_VOLUME };   // what they have when only one of the two is said
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v), within = (v, [from, to]) => typeof v !== "number" || (v >= from && v <= to);

// Gives the shot with its scenes still where they were, the order they are to stand in and which are to go, both by their
// numbers from 0. That is done last, in together().
export function changed(base, asked) {
  const { shape, controls, ...change } = isObject(asked) ? asked : {}, was = base;
  if (!isObject(asked)) throw fault(422, "the change is not an object");
  if (shape !== undefined) base = { ...base, size: shapeSize(shape, base.size) };
  if (base.size.join() === was.size.join()) base = was;
  if (controls !== undefined) {   // given whole, as the keys are, and null for none
    const { controls: before, ...rest } = base;
    base = controls === null ? rest : { ...rest, controls };
    if (!base.music && controls?.rows?.some?.((row) => `${row?.path}`.startsWith("music."))) throw fault(422, "there is no music to control in this video");
  }
  if (!base.scenes) return { shot: changedScene(base, change, { ...SHARED, ...SCENE }) };
  const { scenes, order, remove, ...shared } = change, astray = Object.keys(shared).find((name) => Object.hasOwn(SCENE, name)), count = base.scenes.length;
  if (astray) throw fault(422, `"${astray}" belongs to a scene. Give "scenes", a list with one entry for each of the ${count}`);
  const next = changedValues(base, shared, SHARED), moved = moves(count, order, remove);
  if (scenes === undefined) return { shot: next, ...moved };
  if (!Array.isArray(scenes) || scenes.length !== count) throw fault(422, `"scenes" is a list with one entry for each of the ${count} scenes, {} for one that stays as it is`);
  return { shot: { ...next, scenes: base.scenes.map((scene, i) => changedScene(scene, scenes[i], { name: "a name", ...SCENE }, inScene(i), scenesOf(base)[i])) }, ...moved };
}
function moves(count, order, remove = []) {
  const all = Array.from({ length: count }, (_, i) => i + 1), fits = (list) => Array.isArray(list) && new Set(list).size === list.length && list.every((n) => all.includes(n));
  if (!fits(remove)) throw fault(422, `"remove" is a list of scenes by their numbers, 1 to ${count}`);
  if (remove.length === count) throw fault(422, "a video needs at least one scene");
  if (order !== undefined && !(fits(order) && all.every((n) => order.includes(n) || remove.includes(n)))) throw fault(422, `"order" holds the number of every scene that stays, 1 to ${count}, each once`);
  return { order: order?.filter((n) => !remove.includes(n)).map((n) => n - 1), gone: remove.map((n) => n - 1) };
}
export const inScene = (i) => `in scene ${i + 1}, `;
function changedScene(base, change, may, where = "", whole = base) {   // or a shot that is one scene. whole: with what all scenes share
  const next = changedValues(base, change, may, "", where), angle = angleOf(next), leans = angle !== angleOf(base);
  if (angle === 90) delete next.pageAngle;
  if (next.light && !Object.keys(next.light).length) delete next.light;
  if (next.cursorKeys !== base.cursorKeys && next.cursorKeys) next.cursorKeys = cursorKeys(next.cursorKeys, where);
  if (next.keys !== base.keys) checkKeys(next, leans ? [] : base.keys, where);
  else if (leans) for (const name of ["keys", "cut"]) if (base[name]) next[name] = tipped(whole, angle)[name];   // as when the person does it
  return next;
}
function changedValues(base, change, may, path = "", where = "") {
  if (!isObject(change)) throw fault(422, `${where}${path ? `"${path.slice(0, -1)}"` : "the change"} is not an object`);
  const next = { ...base };
  for (const [name, value] of Object.entries(change)) {
    const rule = may[name], full = path + name;
    if (same(value, base?.[name])) continue;   // a whole shot may be given: what stays the same is no change
    if (value === null && /^((light|cursor)(\.|$)|clicks$|cursorKeys$)/.test(full)) { delete next[name]; continue; }   // as it is by itself
    if (!Object.hasOwn(may, name) || base?.[name] === undefined && !ADDED.includes(full)) throw fault(422, `${where}a change can’t hold "${full}"${full === "page_values" ? ". A page’s own values change in its code, or by the person with a control you give them" : `, only ${Object.keys(may).join(", ")}`}`);
    if (Array.isArray(rule) && !within(value, rule)) throw fault(422, `${where}"${full}" goes from ${rule[0]} to ${rule[1]}`);
    if (rule === "a name" && !(typeof value === "string" && value.trim() && value.length <= 80)) throw fault(422, `${where}"${full}" has 1 to 80 characters`);
    if (rule === "a click" && !CLICK_SOUNDS.includes(value)) throw fault(422, `${where}"${full}" is one of ${CLICK_SOUNDS.join(", ")}`);
    if (rule === "only true" && value !== true) { if (value === false) { delete next[name]; continue; } throw fault(422, `${where}"${full}" is true or false`); }
    next[name] = isObject(rule) ? { ...(full === "clicks" && CLICKS), ...changedValues(base[name], value, rule, `${full}.`, where) } : value;
    if (full === "cursor" && !Object.keys(next.cursor).length) delete next.cursor;
  }
  return next;
}
function cursorKeys(keys, where) {
  const good = (k) => isObject(k) && Object.keys(k).every((name) => ["filmed", "at"].includes(name)) && Number.isFinite(k.filmed) && k.filmed >= 0 && Array.isArray(k.at) && k.at.length === 2 && k.at.every(Number.isFinite);
  if (!Array.isArray(keys) || keys.length > 200 || !keys.every(good)) throw fault(422, `${where}"cursorKeys" is a list of up to 200 like {"filmed": 2.4, "at": [506, 190]}`);
  return keys.toSorted((a, b) => a.filmed - b.filmed);
}
function checkKeys({ keys, pageAngle }, before, where) {   // before: keys whose values may stay, whatever they are
  if (!Array.isArray(keys) || !keys.length || keys.length > 200 || !keys.every(isObject)) throw fault(422, `${where}"keys" is a list of 1 to 200 keys`);
  const may = { ...KEY, ...rangesAt(pageAngle ?? 90) };
  for (const [i, key] of keys.entries()) for (const [name, value] of Object.entries(key)) {
    if (!Object.hasOwn(may, name)) throw fault(422, `${where}a key can’t hold "${name}"`);
    if (Array.isArray(may[name]) && !within(value, may[name]) && !before.some((k) => k[name] === value)) throw fault(422, `${where}"${name}" of key ${i + 1} goes from ${may[name][0]} to ${may[name][1]}${pageAngle === undefined || !["yaw", "pitch"].includes(name) ? "" : ` with the page at ${pageAngle}°`}`);
  }
}

// ---------- two who changed the same shot ----------
// was: the shot as the agent read it. wanted: what the agent makes of it. now: the person's, as it is by this moment. Each
// value that only one of them changed is taken from that one. Where both did, the person's stays, and `stays` names it.
export function together(was, wanted, now, { order, gone = [] } = {}) {
  const a = parts(was), b = parts(wanted), c = parts(now), several = a.scenes.length > 1 || c.scenes.length > 1, stays = [];
  const stay = (where, value) => { stays.push({ where, now: value ?? null }); };
  const names = (...of) => [...new Set(of.flatMap(Object.keys))], object = (entries) => Object.fromEntries(entries.filter(([, v]) => v !== undefined));
  const value = (a, b, c, where, clash = stay) => {
    if (same(a, b)) return c;
    if (same(a, c) || same(b, c)) return b;
    if ([a, b, c].every(isObject)) return object(names(c, b).map((name) => [name, value(a[name], b[name], c[name], `${where}.${name}`)]));
    clash(where, c);
    return c;
  };
  const each = (a, b, c, at) => object(names(c, b).map((name) => [name, (name === "keys" ? keys : value)(a[name], b[name], c[name], at + name)]));

  // A key that one of them took out is gone, and a new one is there. When the two lists don't fit into one another, the
  // person's stays whole: half a move of each is nobody's.
  function keys(a, b, c, where) {
    if (same(a, b) || same(a, c) || same(b, c)) return same(a, b) ? c : b;
    const inB = met(a, b), inC = met(a, c), found = [], list = [...b.filter((_, i) => !inB.includes(i)), ...c.filter((_, i) => !inC.includes(i))];
    let fits = true;
    for (const [i, key] of a.entries()) {
      const mine = b[inB[i]], theirs = c[inC[i]], at = `${where.slice(0, -1)} ${i + 1}`;   // "keys" is what they are called together
      if (mine && theirs) list.push(object(names(theirs, mine).map((name) => [name, value(key[name], mine[name], theirs[name], `${at}, ${name}`, (...clash) => found.push(clash))])));
      else if (theirs) fits &&= same(theirs, key);
      else if (mine && !same(mine, key)) found.push([at, "deleted"]);
    }
    list.sort((x, y) => x.t - y.t);
    if (!fits || !list.length || list.some((k, i) => i && k.t - list[i - 1].t < 0.5 / now.fps)) { stay(where, "all of them as the person has them"); return c; }
    for (const clash of found) stay(...clash);
    return list;
  }

  const place = scenesNow(a.scenes, c.scenes);   // where each scene the agent read stands by now, or -1
  const scenes = a.scenes.map((scene, i) => {
    const mine = b.scenes[i], theirs = c.scenes[place[i]], at = `scene ${i + 1}`;
    if (gone.includes(i)) { if (theirs && !same(scene, theirs)) stay(at, "changed, so it is still there"); return theirs && !same(scene, theirs) ? theirs : null; }
    if (theirs) return each(scene, mine, theirs, several ? `${at}, ` : "");
    if (!same(scene, mine)) stay(at, "deleted");
    return null;
  });
  // Scenes the agent doesn't know keep their places. The others are put into the places that are left.
  const slots = c.scenes.map((_, j) => place.indexOf(j)), known = slots.filter((i) => i >= 0), sorted = (list) => list.every((i, n) => !n || i > list[n - 1]);
  let wish = order && !sorted(order) ? order.filter((i) => known.includes(i)) : [];
  if (wish.length && !sorted(known)) { if (!same(wish, known.filter((i) => wish.includes(i)))) stay("the order of the scenes", known.map((i) => i + 1)); wish = []; }
  const turn = wish.values(), list = slots.map((i, j) => (i < 0 ? c.scenes[j] : scenes[wish.includes(i) ? turn.next().value : i])).filter(Boolean);
  if (!list.length) throw fault(409, "the person has deleted the other scenes meanwhile, and a video needs at least one. Read it again");
  return { shot: withScenes(each(a.shared, b.shared, c.shared, ""), list), stays };
}
// A shot as what its scenes share and what each has of its own.
const parts = (shot) => ({ shared: Object.fromEntries(Object.entries(shot).filter(([name]) => name !== "scenes" && !OWN.includes(name))), scenes: shot.scenes ?? [Object.fromEntries(OWN.filter((name) => shot[name] !== undefined).map((name) => [name, shot[name]]))] });
// Which of `to` each scene has become, or -1: the same, else the one of its name, else one of the same page.
function scenesNow(from, to) {
  const left = new Set(to.keys()), at = from.map(() => -1);
  for (const fits of [same, (a, b) => a.name && a.name === b.name, (a, b) => a.plate.dir === b.plate.dir]) for (const [i, scene] of from.entries()) {
    const j = at[i] < 0 ? [...left].find((j) => fits(scene, to[j])) : undefined;
    if (j !== undefined) { at[i] = j; left.delete(j); }
  }
  return at;
}
// Which of `to` each key has become, or -1. Both lists run forward in time, so each is taken for the one it resembles most, in order.
function met(from, to) {
  const best = Array.from({ length: from.length + 1 }, () => new Array(to.length + 1).fill(0)), at = from.map(() => -1);
  const alike = (p, q) => Object.keys(q).filter((name) => same(p[name], q[name])).length + Math.max(0, 2 - 2 * Math.abs(p.t - q.t)) - 1.5;   // as the page tells its keys
  for (let i = from.length - 1; i >= 0; i--) for (let j = to.length - 1; j >= 0; j--) best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], best[i + 1][j + 1] + alike(from[i], to[j]));
  for (let i = 0, j = 0; i < from.length && j < to.length;) { if (best[i][j] === best[i + 1][j]) i++; else if (best[i][j] === best[i][j + 1]) j++; else at[i++] = j++; }
  return at;
}
