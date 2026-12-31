// Reading, checking and writing a film folder.
import { createHash } from "node:crypto";
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { readdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { CLICK_SOUNDS } from "../../engine/clicks.js";
import { mouseOf } from "../../engine/cursor.js";
import { isSongName } from "../../engine/music.mjs";
import { broughtOver, OWN, scenesOf, withScenes } from "../../engine/scenes.js";
import { controlsProblem } from "./controls.mjs";
import { clean } from "./recipe.mjs";
import { typed } from "./running.mjs";

const PROJECT = dirname(dirname(import.meta.dirname));
const exists = async (p) => !!(await stat(p).catch(() => null));
const modified = async (p) => (await stat(p).catch(() => null))?.mtimeMs ?? 0;
const readJson = async (p) => JSON.parse(await readFile(p, "utf8"));
export const shown = (p) => { const r = relative(PROJECT, p); return typed([r.startsWith("..") ? p : r]); };

// ---------- shot.json ----------
const number = (v) => typeof v === "number" && Number.isFinite(v);
const pair = (v) => Array.isArray(v) && v.length === 2 && v.every(number);
const colour = (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const EASES = ["smootherstep", "smoothstep", "linear", "pass"], VALUES = ["at", "focus", "width", "yaw", "pitch", "fstop"];
// A name, or the two handles of a curve: x1, y1, x2, y2.
const goodEase = (e) => EASES.includes(e) || (Array.isArray(e) && e.length === 4 && e.every(number) && [e[0], e[2]].every((x) => x >= 0 && x <= 1) && [e[1], e[3]].every((y) => y >= -0.5 && y <= 1.5));
// What the computer says about a disk, a folder or a file, in words that help.
export function plainly(e) {
  if (e.code === "ENOSPC" || /No space left/.test(e.message)) return "the disk is full. Free up some space, then try again";
  if (["EACCES", "EPERM", "EROFS"].includes(e.code) && e.path) return `the studio isn’t allowed to use the folder “${basename(dirname(e.path))}”. Check its permissions in Finder, then try again`;
  if (e.code === "EEXIST" && e.syscall === "mkdir") return `there is a file named “${basename(e.path)}” where the studio needs a folder. Rename it, then try again`;
  if (/^404 \S*\/f\d+\.png$|image could not be decoded/.test(e.message)) return "some of the page’s footage is missing or damaged. Ask your agent to record the page again";
  return e.message;
}
export const fault = (status, message) => Object.assign(new Error(message), { status });

const goodMusic = (m) => isSongName(m?.file) && ["start", "volume", "fadeOut", "firstBeat"].every((k) => number(m[k]) && m[k] >= 0) && ["at", "fadeIn"].every((k) => m[k] === undefined || (number(m[k]) && m[k] >= 0)) && m.volume <= 1 && (m.bpm === null || (number(m.bpm) && m.bpm > 0));

const goodClicks = (c) => CLICK_SOUNDS.includes(c?.sound) && number(c.volume) && c.volume >= 0 && c.volume <= 1;
const goodCursor = (c) => typeof c === "object" && c !== null && (c.size === undefined || (number(c.size) && c.size > 0)) && (c.hidden === undefined || c.hidden === true);
const goodCursorKeys = (keys) => Array.isArray(keys) && keys.every((k, i) => number(k?.filmed) && pair(k.at) && (!i || k.filmed > keys[i - 1].filmed));
export const isPictureName = (name) => typeof name === "string" && !/^\.|[/\\\0]/.test(name) && /\.(png|jpe?g|webp|avif)$/i.test(name);
const goodField = (f) => colour(f?.center) && colour(f?.edge) && (f.image === undefined || isPictureName(f.image)) && ["distance", "brightness"].every((k) => f[k] === undefined || (number(f[k]) && f[k] >= 0)) &&
  (f.fit === undefined || f.fit === "whole") && (f.zoom === undefined || (number(f.zoom) && f.zoom >= 1)) && (f.offset === undefined || (Array.isArray(f.offset) && f.offset.length === 2 && f.offset.every(number)));
const goodLook = (l) => number(l?.vignette) && number(l?.grain) && (l.falloff === undefined || (number(l.falloff) && l.falloff >= 0 && l.falloff <= 1));

const goodDir = (dir) => typeof dir === "string" && dir.startsWith(`${PLATES}/`) && /^[\p{L}\p{N}_@-][\p{L}\p{N}_@. -]*$/u.test(dir.slice(PLATES.length + 1));   // a folder of this video, whoever wrote its shot
const goodLight = (l) => typeof l === "object" && l !== null && (l.at === undefined || pair(l.at)) && (l.size === undefined || (number(l.size) && l.size > 0));

// The basic shape. Returns what is wrong with the shot, or null. marks: the named elements of each scene's page, once they
// have been read.
export function shotProblem(s, marks = []) {
  if (typeof s !== "object" || !s) return "the shot is not an object";
  const need = (ok, what) => (ok ? null : what);
  const top = need(number(s.fps) && s.fps > 0, "fps") ?? need(pair(s.size), "size")
    ?? need(s.lens && ["focal", "shutter", "samples"].every((k) => number(s.lens[k])) && s.lens.focal > 0 && s.lens.samples >= 1 && (s.lens.apodize === undefined || (number(s.lens.apodize) && s.lens.apodize >= 0 && s.lens.apodize <= 1)), "lens") ?? need(Number.isInteger(s.lens.samples), "lens.samples")
    ?? need(goodField(s.field), "field") ?? need(goodLook(s.look), "look") ?? need(s.music === undefined || goodMusic(s.music), "music") ?? need(s.clicks === undefined || goodClicks(s.clicks), "clicks") ?? need(s.cursor === undefined || goodCursor(s.cursor), "cursor")
    ?? need(s.scenes === undefined || (Array.isArray(s.scenes) && s.scenes.length > 0 && s.scenes.every((scene) => scene && typeof scene === "object")), "scenes");
  if (top) return `"${top}" is missing or not valid`;
  const odd = controlsProblem(s.controls);
  if (odd) return odd;
  if (!s.scenes) return sceneProblem(s, marks[0]);
  const astray = OWN.find((name) => s[name] !== undefined);
  if (astray) return `"${astray}" stands beside "scenes" and belongs in one of them`;
  for (const [i, scene] of scenesOf(s).entries()) {
    const bad = typeof scene.name !== "string" || !scene.name.trim() ? '"name" is missing or not valid' : sceneProblem(scene, marks[i]);
    if (bad) return `in scene ${i + 1}, ${bad}`;
  }
  return null;
}
function sceneProblem(s, marks) {
  const need = (ok, what) => (ok ? null : what);
  const top = need(s.name === undefined || (typeof s.name === "string" && s.name.trim()), "name") ?? need(number(s.duration) && Math.round(s.fps * s.duration) >= 1, "duration") ?? need(s.floor === undefined, "floor") ?? need(s.pageAngle === undefined || (number(s.pageAngle) && s.pageAngle >= 0 && s.pageAngle <= 90), "pageAngle") ?? need(s.light === undefined || goodLight(s.light), "light")
    ?? need(goodDir(s.plate?.dir), "plate.dir") ?? need(pair(s.plate.page), "plate.page") ?? need(number(s.plate.scale), "plate.scale")
    ?? need(s.plate.from === undefined || number(s.plate.from), "plate.from") ?? need(number(s.plate.widthMm), "plate.widthMm") ?? need(number(s.plate.cornerPx), "plate.cornerPx")
    ?? need(s.plate.shadow && ["zMm", "sigmaPx", "opacity"].every((k) => number(s.plate.shadow[k])) && pair(s.plate.shadow.offsetPx) && colour(s.plate.shadow.color), "plate.shadow")
    ?? need(Array.isArray(s.keys) && s.keys.length > 0, "keys") ?? need(s.cut === undefined || Array.isArray(s.cut), "cut") ?? need(s.cursorKeys === undefined || goodCursorKeys(s.cursorKeys), "cursorKeys");
  if (top) return `"${top}" is missing or not valid`;
  for (const [list, called] of [[s.keys, "key"], [s.cut ?? [], "cut key"]]) for (const [i, k] of list.entries()) {   // a key need not hold every value
    const has = (p) => k?.[p] !== undefined;
    const bad = ["t", "width", "yaw", "pitch", "roll", "fstop"].find((p) => (p === "t" || has(p)) && !number(k?.[p])) ?? ["width", "fstop"].find((p) => k[p] <= 0)
      ?? ["at", "focus"].find((p) => has(p) && !pair(k[p]) && !(typeof k[p] === "string" && (!marks || Object.hasOwn(marks, k[p]))))
      ?? (has("ease") && !goodEase(k.ease) ? "ease" : null);
    if (bad) return `"${bad}" of ${called} ${i + 1} is missing or not valid`;
    if (i && k.t <= list[i - 1].t) return `${called} ${i + 1} is not later than ${called} ${i}`;
  }
  if (Math.floor(s.keys[0].t * s.fps + 1e-6) < 0) return "key 1 is before the start";   // those a cut has put aside can be
  const nowhere = VALUES.find((p) => s.keys.every((k) => k[p] === undefined));
  return nowhere ? `no key has "${nowhere}"` : null;
}

// What is wrong with a shot of this film, down to the names its keys aim at, or null.
export async function problemIn(film, shot, marksFor = (scene) => marksOf(film, scene)) {
  return shotProblem(shot) ?? shotProblem(shot, await Promise.all(scenesOf(shot).map(marksFor)));
}

// The layout shot.json is written by hand in: short settings on one line, one key per line, columns lined up. A list of
// scenes is only written once there are two of them.
export function formatShot(shot) {
  const { scenes, ...top } = shot.scenes?.length === 1 ? withScenes(shot, scenesOf(shot)) : shot, lines = laid(top, "  ");
  if (scenes) lines.push(`"scenes": [\n${scenes.map((scene) => `    { ${laid(scene, "      ").join(",\n      ")} }`).join(",\n")}\n  ]`);
  return `{\n  ${lines.join(",\n  ")}\n}\n`;
}
function laid(part, by) {   // by: how far in it stands
  const value = (v) => Array.isArray(v) ? `[${v.map(value).join(", ")}]`
    : v && typeof v === "object" ? `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${value(x)}`).join(", ")} }` : JSON.stringify(v);
  const entry = ([k, v]) => `${JSON.stringify(k)}: ${value(v)}`;
  const { keys, cut, plate, controls, ...rest } = part, isBlock = ([, v]) => v && typeof v === "object" && !Array.isArray(v);
  const lines = [Object.entries(rest).filter((e) => !isBlock(e)).map(entry).join(", ")];
  if (plate) {
    const { cornerPx, shadow, ...sheet } = plate;
    lines.push(`"plate": { ${Object.entries(sheet).map(entry).join(", ")},\n${by}           ${entry(["cornerPx", cornerPx])}, ${entry(["shadow", shadow])} }`);
  }
  lines.push(...Object.entries(rest).filter(isBlock).map(entry));
  if (controls) lines.push(`"controls": { ${entry(["name", controls.name])}, "rows": [\n${controls.rows.map((row) => `${by}  ${value(row)}`).join(",\n")}\n${by}] }`);
  const table = (name, keys) => lines.push(`${JSON.stringify(name)}: [\n${rowsOf(keys, value).map((row) => `${by}  ${row}`).join(",\n")}\n${by}]`);
  if (keys) table("keys", keys);
  if (cut?.length) table("cut", cut);   // the keys a cut has put aside
  return lines;
}
function rowsOf(keys, value) {
  const names = [...new Set(keys.flatMap(Object.keys))];
  const cell = (k, n) => !(n in k) ? "" : `${JSON.stringify(n)}: ${n === "t" && Number.isInteger(k.t) ? k.t.toFixed(1) : value(k[n])}`;
  const rows = keys.map((k) => names.map((n) => cell(k, n)));
  const width = names.map((_, i) => Math.max(...rows.map((r) => r[i].length)) + 2);
  const row = (r) => {
    const last = r.findLastIndex(Boolean);
    return `{ ${r.map((c, i) => (i === last ? c : (c && c + ",").padEnd(width[i]))).join("").trimEnd()} }`;
  };
  return rows.map(row);
}

// Which version of the shot a text holds. Only its content counts, not how it is laid out.
export function versionOf(text) {
  let content = text;
  try { content = JSON.stringify(JSON.parse(text)); } catch { /* not JSON: the text itself */ }
  return createHash("sha256").update(content).digest("base64url").slice(0, 16);
}

// Whole or not at all: nobody ever reads half a file, also when the studio ends in the middle of it. still: asked at the
// last moment whether it may be replaced. Returns whether it was.
let puts = 0;   // two can write the same file at once, each beside it under a name of its own
const beside = (path) => join(dirname(path), `.${basename(path)}.${process.pid}-${++puts}.tmp`);
export async function put(path, what, still, mode) {   // mode: who may read it, if not everyone
  const temp = beside(path);
  try {
    await writeFile(temp, what, { mode });
    if (still && !still()) return false;
    renameSync(temp, path);   // in the same moment as that look
    return true;
  } finally { await rm(temp, { force: true }); }
}
export const writeShot = (film, text, still) => put(join(film, "shot.json"), text, still);

// ---------- the film ----------
// What the page needs to open the film, or { missing: { kind, title, detail, commands } }. kind: "gone", "unfilmed" or
// "unready", which have a page of their own. The commands are for an agent, which hears them from its tools (api.mjs).
export const GONE = "This video isn’t here";
export async function readFilm(film) {
  const missing = (title, detail, commands = [], kind, why) => ({ missing: { kind, title, detail, commands, film: titleOf(film), why } });   // why: for an agent, where the person is told something else
  const broken = (why) => missing("This video can’t be opened", "Something in its shot.json isn’t right. Ask your agent to fix it, and the video opens here by itself.", [], undefined, why);
  const shotPath = join(film, "shot.json");
  if (!await exists(shotPath)) return missing(GONE, `There is no shot.json in ${short(film)}.`, [], "gone");
  let shot;
  try { shot = broughtOver(await readJson(shotPath)); } catch (e) { return broken(`shot.json can’t be read: ${e.message}`); }
  const shape = shotProblem(shot);
  if (shape) return broken(`In ${shotPath}, ${shape}.`);

  const plates = platesOf(film, shot);
  for (const plate of plates) {
    const name = basename(plate), manifest = `node engine/tools/manifest.mjs ${shown(plate)}`, proxies = `node engine/tools/proxies.mjs ${shown(film)}`;
    if (!await exists(join(plate, "events.json")) || !await exists(join(plate, "f00000.png"))) {
      const recipe = await recipeOf(film, plate) ?? join(film, "capture", "<recipe>.json");
      return missing("This video’s footage is missing", `There are no frames in ${plate}`, [`npm run capture -- ${shown(recipe)}`, manifest, proxies], "unfilmed");
    }
    if (await modified(join(plate, "frames.json")) <= await modified(join(plate, "report.json")))
      return missing("This video isn’t ready yet", `frames.json is missing from the "${name}" plate, or older than its frames`, [manifest, proxies], "unready");
    const captured = await modified(join(plate, "report.json"));
    for (const n of new Set(await readJson(join(plate, "frames.json")))) {
      if (await modified(join(plate, "proxy", `f${String(n).padStart(5, "0")}.png`)) <= captured)
        return missing("This video isn’t ready yet", `The studio plays small copies of the "${name}" frames, and they are missing or older than the frames`, [proxies], "unready");
    }
  }

  const problem = await problemIn(film, shot);
  if (problem) return broken(`In ${shotPath}, ${problem}.`);
  const pages = await Promise.all(scenesOf(shot).map((scene) => pageOf(film, scene.plate)));
  return { film: titleOf(film), shot, pages: [...pages, ...await otherPages(film, plates)] };   // pages: what is on the page of each scene, then those that a take or a scene brought back may still need
}
export const short = (path) => (path === homedir() || path.startsWith(homedir() + sep) ? `~${path.slice(homedir().length)}` : path);
async function siteOf(film, plate) {
  const file = await recipeOf(film, resolve(film, plate.dir)), { url, folder, vars, again, steps = [], duration, wanted = duration } = file ? await readJson(file) : {};
  return url ? { site: { url: clean(url), ...(folder && { folder: short(folder) }) }, ...(vars && { vars }), ...(again && { again }), ...(steps.some((s) => s.do === "click" && s.box) && { steps: steps.map(({ at, do: what, dur, words, point, box }) => ({ at, do: what, dur, words, point, box })), seconds: wanted }) } : { site: null };
}
export const filmedWith = siteOf;   // its custom properties, and what happens on it
// Where a page comes from, what is on it, how many frames of it were filmed and which of them differ.
export const pageOf = async (film, plate) => { const list = await readJson(join(resolve(film, plate.dir), "frames.json")); return { plate: plate.dir, ...await siteOf(film, plate), marks: await marksOf(film, { plate }), elements: await elementsOf(film, { plate }), mouse: await mouseIn(film, plate), frames: list.length, distinct: [...new Set(list)] }; };
async function otherPages(film, known) {
  const all = await Promise.all((await readdir(join(film, PLATES)).catch(() => [])).map(async (name) => {
    const at = join(film, PLATES, name);
    if (known.includes(at) || /\.(new|filming)-\d/.test(name) || !await exists(join(at, "proxy", "f00000.png"))) return null;   // or it is still being made
    const { scale } = await readJson(join(at, "events.json")).catch(() => ({}));
    return pageOf(film, { dir: `${PLATES}/${name}`, scale }).catch(() => null);
  }));
  return all.filter(Boolean);
}
export const PLATES = "public/plates";
// Whether a page is there to be shown: one that was filmed, with its small copies.
export const isFilmed = async (film, dir) => (await Promise.all(["events.json", "f00000.png", "proxy/f00000.png"].map((f) => exists(join(resolve(film, dir), f))))).every(Boolean);
// The plate folders a shot uses, each once.
export const platesOf = (film, shot) => [...new Set(scenesOf(shot).map((scene) => resolve(film, scene.plate.dir)))];
// The name it was given in the studio, else its folder's, written as a name: "my-film" is My film. The folder and
// its address stay as they are. Read and written in one go, so that of two changes at once neither is lost.
const aboutOf = (film) => { try { return { ...JSON.parse(readFileSync(join(film, "film.json"), "utf8")) }; } catch { return {}; } };
function setAbout(film, what) {
  const path = join(film, "film.json"), temp = beside(path);
  try { writeFileSync(temp, JSON.stringify({ ...aboutOf(film), ...what }, null, 2) + "\n"); renameSync(temp, path); } finally { rmSync(temp, { force: true }); }
}
export function titleOf(film) {
  const { name } = aboutOf(film);
  if (typeof name === "string" && name.trim()) return name;
  const called = basename(film).replace(/[-_]+/g, " ").trim();
  return called.charAt(0).toUpperCase() + called.slice(1);
}
export const checkName = (name) => { if (typeof name !== "string" || !name.trim() || name.length > 80) throw fault(422, "a name has 1 to 80 characters"); };
export async function nameFilm(film, name) {
  checkName(name);
  await setAbout(film, { name: name.trim() });
}
// The project folder it was made from: the one an agent worked in, else the folder of the site that was chosen for it. Or null.
export const belongTo = (film, project) => setAbout(film, { project });
// One made from the terminal, to try the controls on (first.mjs). It is that until it has a second scene.
export const firstTake = (film) => setAbout(film, { first: true });
export const isFirstTake = async (film) => aboutOf(film).first === true && scenesOf(await readJson(join(film, "shot.json"))).length === 1;
export async function projectOf(film) {
  const { project } = aboutOf(film), folder = typeof project === "string" ? project : (await readJson(join(film, "capture", "page.capture.json")).catch(() => null))?.folder;
  return typeof folder === "string" ? realpath(folder).catch(() => folder) : null;
}
// The recipe a plate was captured from.
export async function recipeOf(film, plate) {
  for (const f of await readdir(join(film, "capture")).catch(() => [])) {
    const r = await readJson(join(film, "capture", f)).catch(() => null);
    if (r?.out && resolve(film, "capture", r.out) === plate) return join(film, "capture", f);
  }
}
// Every element that can be seen on the page a scene films. None where the film has no list of them.
export const elementsOf = async (film, scene) => (await readJson(join(resolve(film, scene.plate.dir), "elements.json")).catch(() => null))?.elements ?? [];
// Whether the mouse went anywhere on it, so that a cursor can be shown.
export const mouseIn = async (film, { dir }) => { const mouse = mouseOf(await readJson(join(resolve(film, dir), "events.json")).catch(() => ({ events: [] }))); return mouse.stops.length ? mouse : null; };
// The named elements of that page, in its own px. Undefined when the page isn't there.
export async function marksOf(film, { plate: { dir, scale: k } }) {
  const read = await readJson(join(resolve(film, dir), "events.json")).catch(() => null);
  return read ? Object.fromEntries(read.events.filter((e) => e.do === "mark" && e.box).map((e) => [e.name, { x: e.box.x / k, y: e.box.y / k, w: e.box.w / k, h: e.box.h / k }])) : undefined;
}
