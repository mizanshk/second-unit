// Takes: the versions of the film, in its takes/ folder, one <n>.json and <n>.jpg each. One of them is open, and shot.json
// holds the same as that one. Its number lies in .open. Where that is missing, it is the take that holds the same as
// shot.json. When none does, shot.json is a take of its own, with the next number, that gets its file with the first save.
// On the way from one take to another .open also says which it comes from and the version shot.json has until then. So a
// studio that ends in between leaves the first one open, and not its film under the other's name.
import { mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { broughtOver, scenesOf } from "../../engine/scenes.js";
import { fault, formatShot, isFilmed, marksOf, problemIn, put, versionOf } from "./film.mjs";

export function picture(jpg, frame = 0) {
  const bytes = Buffer.from(String(jpg), "base64");
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw fault(422, "the thumbnail is not a JPEG");
  if (!Number.isInteger(frame)) throw fault(422, "the frame is not a number");
  return bytes;
}

export function takesOf(film) {
  const dir = join(film, "takes"), counter = join(dir, ".last"), opened = join(dir, ".open"), file = (n, ext) => join(dir, `${n}.${ext}`);
  const removed = new Map();   // kept until the studio stops, so a delete can be undone

  const read = async (n) => {   // the number is the file's: one that was copied by hand still says the first one's inside
    try { const take = JSON.parse(await readFile(file(n, "json"), "utf8")); return take && { ...take, n, shot: broughtOver(take.shot) }; } catch { throw fault(404, `there is no take ${n}`); }
  };
  const write = (take) => put(file(take.n, "json"), JSON.stringify(take, null, 2) + "\n");
  const numbers = async () => (await readdir(dir).catch(() => [])).map((f) => /^(\d+)\.json$/.exec(f)?.[1]).filter(Boolean).map(Number);
  const numberIn = async (path) => Number(/^\d+/.exec(await readFile(path, "utf8").catch(() => ""))?.[0] ?? NaN);
  const next = async () => Math.max(0, ...[await numberIn(counter), await numberIn(opened), ...await numbers()].filter((n) => n >= 0)) + 1;   // a deleted take's number is never used again

  // Which take is open. text: what is in shot.json
  const said = async () => /^(\d+)(?: from (\d+) at (\S+))?/.exec(await readFile(opened, "utf8").catch(() => "")) ?? [];
  async function open(text) {
    const [, to, from, before] = await said();
    if (to) return Number(from && versionOf(text) === before ? from : to);
    let shot; try { shot = broughtOver(JSON.parse(text)); } catch { return next(); }
    const holds = async (n) => { try { return isDeepStrictEqual(JSON.parse(formatShot((await read(n)).shot)), shot); } catch { return false; } };
    for (const n of (await numbers()).sort((a, b) => b - a)) if (await holds(n)) return n;
    return next();
  }
  const turnTo = async (n, from, text) => { await mkdir(dir, { recursive: true }); await put(opened, `${n}${from === undefined ? "" : ` from ${from} at ${versionOf(text)}`}\n`); };
  // Before anything changes beside it: from now on it is this one, whatever shot.json holds.
  const hold = async (text) => { const [, n, from] = await said(); if (!n || from) await turnTo(await open(text)); };

  // Newest first. A file that is not a take the studio can show is listed as a problem, without a shot. The open one is
  // there in any case: `loose` while it has no file of its own.
  async function list(text) {
    const n = await open(text), takes = await files(n);
    if (takes.some((t) => t.n === n && t.shot)) return takes;
    let shot; try { shot = broughtOver(JSON.parse(text)); } catch { return takes; }
    const savedAt = ((await stat(join(film, "shot.json")).catch(() => null))?.mtime ?? new Date(0)).toISOString();
    return [...takes.filter((t) => t.n !== n), { n, name: `Take ${n}`, savedAt, circled: false, frame: 0, shot, loose: true }].sort((a, b) => b.n - a.n);
  }
  async function files(open) {   // the open one is on screen, whatever has become of its page
    const all = (await numbers()).sort((a, b) => b - a), pages = new Map(), filmed = new Map();   // most takes film the same pages
    const isThere = ({ plate: { dir } }) => { if (!filmed.has(dir)) filmed.set(dir, isFilmed(film, dir)); return filmed.get(dir); };
    const marksFor = (scene) => { const { dir } = scene.plate; if (!pages.has(dir)) pages.set(dir, marksOf(film, scene)); return pages.get(dir); };
    return Promise.all(all.map(async (n) => {
      const take = await read(n).catch(() => null);
      const name = typeof take?.name === "string" && take.name.trim() ? take.name : `Take ${n}`;
      const written = (await stat(file(n, "json")).catch(() => null))?.mtime ?? new Date(0);
      const savedAt = Number.isNaN(Date.parse(take?.savedAt)) ? written.toISOString() : take.savedAt;
      if (await problemIn(film, take?.shot, marksFor) || n !== open && !(await Promise.all(scenesOf(take.shot).map(isThere))).every(Boolean)) return { n, name, savedAt, circled: false, frame: 0, problem: true };
      return { n, name, ...(typeof take.about === "string" && { about: take.about }), savedAt, circled: take.circled === true, frame: Number.isInteger(take.frame) ? take.frame : 0, shot: take.shot };
    }));
  }
  // The words are an agent's: what is different about a take it made.
  async function add(shot, frame, jpg, { name, about } = {}) {
    const bytes = picture(jpg, frame), n = await next(), words = about?.replace(/[\s\p{C}]+/gu, " ").trim().slice(0, 80);
    await mkdir(dir, { recursive: true });
    await put(counter, `${n}\n`);
    await put(file(n, "jpg"), bytes);
    const take = { n, name: name?.slice(0, 80) ?? `Take ${n}`, ...(words && { about: words }), circled: false, savedAt: new Date().toISOString(), frame, shot };
    await write(take);
    return { n, name: take.name };
  }
  // What the open take holds now. One that holds it already stays as it is, with its time.
  async function keep(n, shot, frame, jpg) {
    const was = await read(n).catch(() => null);
    if (isDeepStrictEqual(was?.shot, shot)) return;
    const bytes = picture(jpg, frame);
    await mkdir(dir, { recursive: true });
    if (!((await numberIn(counter)) >= n)) await put(counter, `${n}\n`);
    await put(file(n, "jpg"), bytes);
    await write({ ...(was ?? { n, name: `Take ${n}`, circled: false }), savedAt: new Date().toISOString(), frame, shot });
  }
  async function change(n, { name, circled }) {
    const take = await read(n);
    if (typeof name === "string" && name.trim()) take.name = name.trim().slice(0, 80);
    if (typeof circled === "boolean") take.circled = circled;
    await write(take);
  }
  async function remove(n) {
    const text = await readFile(file(n, "json"), "utf8").catch(() => { throw fault(404, `there is no take ${n}`); });
    removed.set(n, { text, jpg: await readFile(file(n, "jpg")).catch(() => null) });
    await rm(file(n, "json"));
    await rm(file(n, "jpg"), { force: true });
  }
  async function restore(n) {
    const kept = removed.get(n);
    if (!kept) throw fault(404, `take ${n} can’t be brought back`);
    await put(file(n, "json"), kept.text);
    if (kept.jpg) await put(file(n, "jpg"), kept.jpg);
    removed.delete(n);
  }
  return { list, open, hold, turnTo, read, add, keep, change, remove, restore };
}

// As many words of a name as fit in a file name, or none.
export function fileWords(name) {
  const [first = "", ...words] = name.normalize("NFC").toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  let short = [...first].slice(0, 24).join("");
  for (const w of words) { if (short.length + w.length >= 24) break; short += `-${w}`; }
  return short;
}
// What a take is called in a file name: its number, or the words of the name it was given.
export const takeFileName = ({ n, name }) => (name !== `Take ${n}` && fileWords(name)) || `take${n}`;
