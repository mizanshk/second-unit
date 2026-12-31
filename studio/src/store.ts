// Everything the studio knows, and the edits that change it. The stage (stage.ts) and React both follow this.
import { useSyncExternalStore } from "react";
import type { AnyShot, Box, Control, Ease, Held, Key, Music, Point, Pose, Ref, Shot } from "../../engine/film.js";
import { PLACED } from "../../engine/background.js";
import { angleOf, rangesAt, seen } from "../../engine/angle.js";
import { CLICK_VOLUME } from "../../engine/clicks.js";
import { CURSOR, cursorSize, turned, type Mouse } from "../../engine/cursor.js";
import { clicksIn, restsIn } from "./clicks/times";
import { cut, reach } from "../../engine/cut.js";
import { allKeys, heldAt, tipped } from "../../engine/path.js";
import { broughtOver, frameOf, framesOf, momentOf, scenesOf, withScenes } from "../../engine/scenes.js";
import { lightSize } from "../../engine/surface.js";
import type { Listed } from "./elements";
import { seconds } from "./format";
import { tell } from "./tell";
import { dismiss, toast } from "./Toasts";

export type Page = { plate: string; site: { url: string; folder?: string } | null; marks: Record<string, Box>; elements: Listed[]; mouse?: Mouse | null; frames: number; distinct: number[]; vars?: Record<string, string>; again?: string; steps?: PageStep[]; seconds?: number };   // again: when it was last recorded again; steps: what happens on it, if a click is among it, and how long it is filmed for; plate: its folder; site: where it comes from, the folder only if one was chosen; vars: the custom properties it was filmed with; what is on the page, and which of its frames differ
export type PageStep = { at: number; do: string; dur?: number; words?: string; point?: Point; box?: [number, number, number, number] };
export type FilmData = { film: string; folder: string; command: string; version: string; take: number; takes: Take[]; pictured: boolean; seen: string | null; shot: AnyShot; pages: Page[] };   // seen: its last picture, of the open take or else the one in the list. pages: one for each scene, then those no scene films now
export type Take = { n: number; name: string; about?: string; circled: boolean; loose?: boolean; savedAt: string; frame: number } & ({ shot: AnyShot; problem?: undefined } | { shot?: undefined; problem: true });   // about: the agent's words for a take it made; circled: a favourite; loose: it is only in shot.json yet
export type Kind = "low" | "medium" | "high";
export type Render = { kind: Kind; done: number; total: number };
export type Rendered = { file: string; path: string; at: string; bytes: number };
export type Finished = { file: string; path: string; bytes: number; width: number; height: number; seconds: number | null; missed?: boolean };   // missed: it couldn't go to the folder chosen in the settings
export type Missing = { kind?: "gone" | "unfilmed" | "unready" | "stopped"; title: string; detail: string; commands: string[]; film?: string };
export type Song = { duration: number; bpm: number | null; firstBeat: number; rate: number; peaks: Uint8Array; written: number };   // what is known of a song; peaks: 0..255, `rate` of them a second; written: when its file was
export type Heard = Song | { problem: string; missing: boolean };
export type Pick = "at" | "focus";
export type Path = (string | number)[];   // into the shot; ["key", name] is a value at the playhead, ["page", "--name"] one of the filmed page
export type Here = { scene: number; time: number };   // a moment: a scene, from 0, and the seconds since it began
export type Step = { before: AnyShot; after: AnyShot; from: Here; to: Here };   // one undo step, and where the playhead was at both ends of it
export type Waiting = { values?: Record<string, string>; times?: number[]; past?: Step[] };   // what a page is to have and its picture doesn't yet, and when its steps are to happen; past: the steps to undo when it began to be filmed for that
type OnDisk = { version: string; take: number; shot?: AnyShot; problem?: string; later?: boolean };   // shot.json as someone else left it, and the take it is. later: its pages are still being made, and it comes by itself once they are there

export type State = {
  status: "starting" | "missing" | "loading" | "ready";
  missing: Missing | null;
  data: Omit<FilmData, "shot" | "version" | "take" | "takes"> | null;
  whole: AnyShot; saved: AnyShot;   // the film, with all its scenes
  scene: number;            // the one on screen: the one the playhead is in
  shot: Shot;               // that scene, as a shot of its own. set() keeps it up to date. With one scene it is the whole film
  version: string;          // which shot.json `saved` is
  theirs: boolean;          // a newer shot.json is waiting for an answer
  past: Step[]; future: Step[];
  time: number;             // seconds since the scene began; on a key it is exactly the key's own time
  onCursor: number | null;  // which stop of the cursor is meant, and not the camera's key at the playhead
  playing: boolean;
  trying: boolean;          // the picture runs through one move over and over; the playhead stays on its key
  loop: boolean;            // it starts again at the end, until it is paused
  muted: boolean;           // the song and the clicks, while listening; a render always has them
  songs: Record<string, Heard>;   // by file, once the server has read them
  adding: string | null;    // the name of a song on its way in
  dropping: boolean;        // a file is being dragged over the window
  beat: number | null;      // the one something has just settled on, in seconds of the song
  background: { adding: boolean; over: boolean; problem: string | null; shown?: string; own?: { file: string; changed: number }[] };   // a picture on its way in, one being dragged over the window, why the shot's own can't be shown, the one that can be seen, and those in the film's folder
  pick: Pick | null;
  hover: number | null;     // what is lit under the pointer, by its place in elements(), or PAGE
  markers: boolean;
  sharp: boolean;           // dim what is out of focus
  view: [number, number];   // the canvas's size on the page
  samples: number;          // in the picture on screen
  saving: boolean;
  panel: "takes" | "render" | null;
  side: boolean;   // whether the side panel is there
  takes: Take[];            // newest first
  take: number;             // the one that is open. There always is one
  compare: "all" | "chosen" | null;   // the takes lie side by side over the picture: every one, to choose from, or those that are chosen
  chosen: number[];         // for that, kept while the page is open
  render: Render | null;
  rendered: Rendered[];     // the newest files in out/
  finished: Finished | null;   // the render that ended last, while this page was open
  coming: { scenes: number; again: string | null } | null;   // scenes an agent is filming, which are not in the film yet. again: the name of the one it films anew
  filming: { done: number; total: number } | null;   // the page's seconds, while the film stands on its still picture
  waiting: Record<string, Waiting>;   // by the folder of the page
  away: "stopped" | "other film" | null;   // why the server can't be talked to
  lost: boolean;            // the browser has taken the graphics away, so there is no picture for now
  surface: number;          // counts the canvases: the one before got no graphics any more
  soft: string | null;      // what stood in for it, out of focus, when that happened last
};

let state: State = {
  status: "starting", missing: null, data: null, whole: null!, saved: null!, scene: 0, shot: null!, version: "", theirs: false, past: [], future: [], time: 0, onCursor: null,
  playing: false, trying: false, loop: true, muted: false, songs: {}, adding: null, dropping: false, beat: null, background: { adding: false, over: false, problem: null }, pick: null, hover: null, markers: true, sharp: false, view: [0, 0], samples: 0, saving: false,
  panel: null, side: true, takes: [], take: 0, compare: null, chosen: [], render: null, rendered: [], finished: null, coming: null, filming: null, waiting: {}, away: null, lost: false, surface: 0, soft: null,
};
type Listener = (now: State, before: State) => void;
const listeners = new Set<Listener>();
export const getState = () => state;
export const subscribe = (f: Listener) => { listeners.add(f); return () => { listeners.delete(f); }; };
export function set(patch: Partial<State>) {
  const before = state;
  state = { ...state, ...patch };
  if (patch.time !== undefined && patch.onCursor === undefined) state.onCursor = null;
  if (patch.whole || patch.scene !== undefined) state.shot = scenesOf(state.whole)[state.scene];
  for (const f of [...listeners]) f(state, before);
}
export const pageNow = (s: State) => s.data!.pages.find((p) => p.plate === s.shot.plate.dir)!;   // of the scene on screen
export const refilmed = (s: State, before: State) => s.data !== before.data && before.data!.pages.some((p) => !s.data!.pages.includes(p));
// Whether it can take the place of the film on screen just like that. One with a page that has come since can't.
export const fits = (whole: AnyShot) => scenesOf(whole).every(({ plate }) => state.data!.pages.some((p) => p.plate === plate.dir));
export const useStore = <T,>(select: (s: State) => T): T => useSyncExternalStore(subscribe, () => select(state));

// ---------- values in the shot ----------
const valueIn = (shot: Shot, path: Path): unknown => (path[0] === "pageAngle" ? angleOf(shot) : path[0] === "light" && path[1] === "size" ? lightSize(shot) : path[0] === "cursor" && path[1] === "size" ? cursorSize(shot) : path.reduce<any>((o, k) => o?.[k], shot));
function withValue(node: any, [k, ...rest]: Path, value: unknown): any {
  const copy = Array.isArray(node) ? [...node] : { ...node };
  copy[k] = rest.length ? withValue(node[k], rest, value) : value;
  if (copy[k] === undefined) delete copy[k];
  return copy;
}
// The same content, whatever order it was written in.
export const same = (a: any, b: any): boolean => a === b || (!!a && !!b && typeof a === "object" && typeof b === "object" && Array.isArray(a) === Array.isArray(b)
  && [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k])));
export const hasEdits = (s: State) => !same(s.whole, s.saved);
export const isWaiting = (s: State) => Object.keys(s.waiting).length > 0;   // a value of the page is only in the film once the page has been filmed with it
export const isEdited = (s: State) => s.theirs || hasEdits(s) || isWaiting(s);

// ---------- values of the filmed page ----------
// They stand in its recipe, and for another one its picture has to be taken again (controls/again.ts). The shot keeps the
// page it has until then, and the value waits. Only a control reaches them, and it knows what the page has by itself.
export const pageIn = (s: State, dir: string) => s.data!.pages.find((p) => p.plate === dir);
export const controlOf = (s: State, name: string): Control | undefined => s.shot.controls?.rows.find((c) => c.path === `page.${name}`);
export const asCss = (c: Control | undefined, v: unknown) => (c?.kind === "text" ? `"${String(v).replace(/["\\]/g, "\\$&")}"` : `${v}${c?.kind === "slider" ? c.unit ?? "" : ""}`);   // words are a string there, in quotes
function valueOnPage(s: State, name: string, values: Record<string, string> = {}) {
  const c = controlOf(s, name), v = values[name] ?? asCss(c, c?.value);
  return c?.kind === "slider" ? parseFloat(v) : c?.kind === "text" ? v.replace(/^"|"$/g, "").replace(/\\(.)/g, "$1") : v;
}
let refilm: () => void;
export const onWaiting = (f: typeof refilm) => { refilm = f; };
// A step of the page happens at another second of it from now on.
export function moveStep(dir: string, n: number, at: number) {
  const was = state.waiting[dir], times = was?.times ?? pageIn(state, dir)!.steps!.map((s) => s.at);
  if (times[n] === at) return;
  set({ waiting: { ...state.waiting, [dir]: { ...was, times: times.with(n, at) } } });
  refilm();
}
// These scenes show another page from now on: the same one with other values. A step to undo.
export function turnPage(from: string, to: string) {
  const { whole } = state, { [from]: _, ...waiting } = state.waiting;
  const next = turned(whole, from, pageIn(state, to)!, pageIn(state, from)?.mouse), at = momentNow(state);
  set({ waiting, ...(!same(whole, next) && { whole: next, ...step(whole, next, at, at) }) });
}

// ---------- which key is which ----------
// A key keeps its identity through every edit. It is held under a symbol, which copies carry along and JSON leaves out.
const ID = Symbol("key");
type Known = Key & { [ID]?: number };
let count = 0;
const origins = new Map<number, Key>();   // what Reset gives back: a key as it was last saved or, until then, as it was added
export const idOf = (k: Key) => (k as Known)[ID]!;
const known = (k: Key, id = ++count): Key => { const key = { ...k, [ID]: id }; origins.set(id, key); return key; };
const everyKey = ({ keys, cut }: Shot) => (cut ? [...keys, ...cut] : keys);   // also those a cut has put aside
const remember = (whole: AnyShot) => { for (const shot of scenesOf(whole)) for (const k of everyKey(shot)) origins.set(idOf(k), k); };
export const newKeys = (keys: Key[]) => keys.map((k) => known(k));

// A shot out of a file has keys nobody has met. Going through both in order, each is taken for the one it resembles most
// among those that were there; one that resembles none is new.
function meetKeys(b: Key[], a: Key[] = []): Key[] {
  const best = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  const alike = (p: Key, q: Key) => Object.keys(q).filter((k) => same(p[k as keyof Key], q[k as keyof Key])).length + Math.max(0, 2 - 2 * Math.abs(p.t - q.t)) - 1.5;
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], best[i + 1][j + 1] + alike(a[i], b[j]));
  const keys: Key[] = [];
  for (let i = 0, j = 0; j < b.length;) {
    if (i < a.length && best[i][j] === best[i + 1][j]) i++;
    else if (best[i][j] === best[i][j + 1]) keys.push(known(b[j++]));
    else keys.push({ ...b[j++], [ID]: idOf(a[i++]) } as Key);
  }
  return keys;
}
// Each scene is compared with the one of its name or, when that is a new one, with one that has no other.
function meet(shot: AnyShot, like?: AnyShot): AnyShot {
  const whole = broughtOver(shot), all = scenesOf(whole), left = like ? [...scenesOf(like)] : [];
  const named = all.map(({ name }) => { const i = left.findIndex((s) => s.name === name); return i < 0 ? undefined : left.splice(i, 1)[0]; });
  const keys = all.map((s, i) => { const was = named[i] ?? left.shift(); return { keys: meetKeys(s.keys, was?.keys), ...(s.cut && { cut: meetKeys(s.cut, was?.cut) }) }; });
  return "scenes" in whole ? { ...whole, scenes: whole.scenes.map((s, i) => ({ ...s, ...keys[i] })) } : { ...whole, ...keys[0] };
}
// The scene that has some of these keys, wherever it stands by now, or -1.
const sceneWith = (whole: AnyShot, keys: Key[]) => scenesOf(whole).findIndex((s) => everyKey(s).some((k) => keys.some((own) => idOf(own) === idOf(k))));
// A scene as it was in the saved film. None for one that is new; a film's only scene is the one it always had.
export const savedScene = (s: State, shot = s.shot): Shot | undefined => { const i = sceneWith(s.saved, everyKey(shot)); return scenesOf(s.saved)["scenes" in s.whole ? i : Math.max(0, i)]; };

// ---------- time ----------
// Keys and the playhead count from the start of their scene. What the person reads, and the frames, count through the film.
export { frameOf, framesOf };
const frameAt = (t: number, fps: number) => Math.floor(t * fps + 1e-6);
// A frame's time as it is written in the shot: short, and never a hair before the frame it names.
export const short = (t: number) => Math.ceil(t * 1e5 - 1e-3) / 1e5;
const timeOf = (frame: number, fps: number) => short(frame / fps);
export const startOf = (whole: AnyShot, scene: number) => frameOf(whole, { scene, time: 0 }) / whole.fps;
export const startNow = (s: State) => startOf(s.whole, s.scene);
export const lengthOf = (whole: AnyShot) => ("scenes" in whole ? framesOf(whole) / whole.fps : whole.duration);
let last: Here = { scene: 0, time: 0 };   // the same one until the playhead moves
export const momentNow = ({ scene, time }: Here): Here => (last.scene === scene && last.time === time ? last : last = { scene, time });

// The key at a time, or -1. The shot's last frame also stands for a key at its very end.
export function keyAt(shot: Shot, time: number): number {
  const { keys, fps, duration } = shot, frame = frameAt(time, fps), last = framesOf(shot) - 1;
  const nearest = (fits: (k: Key) => boolean) => keys.reduce((b, k, i) => (fits(k) && (b < 0 || Math.abs(k.t - time) < Math.abs(keys[b].t - time)) ? i : b), -1);
  const here = nearest((k) => frameAt(k.t, fps) === frame);
  return here >= 0 || frame < last ? here : nearest((k) => frameAt(k.t, fps) >= last && k.t <= duration + 1e-6);
}
// Where the playhead comes to rest: on the key that is there, else on the frame.
const rest = (shot: Shot, time: number) => {
  const i = keyAt(shot, time);
  return i >= 0 ? shot.keys[i].t : frameOf(shot, time) / shot.fps;
};
// The same in another film. A scene that is not there is the last.
export const stand = (whole: AnyShot, { scene, time }: Here): Here => { const all = scenesOf(whole), at = Math.min(scene, all.length - 1); return { scene: at, time: rest(all[at], time) }; };
// The same second of another take, whatever its scenes are, or its end. At a cut it stays on its own side.
export function standIn(whole: AnyShot, from: AnyShot, at: Here): Here {
  const all = scenesOf(whole), before = scenesOf(from).slice(0, at.scene).reduce((sum, s) => sum + s.duration, 0);
  let scene = 0, time = before + at.time;
  for (const { duration } of all.slice(0, -1)) { if (time < duration - 1e-6 || at.time && time < duration + 1e-6) break; time = Math.max(0, time - duration); scene++; }
  return stand(whole, { scene, time });
}
const paused = (): Partial<State> => (state.playing ? { playing: false, time: rest(state.shot, state.time) } : {});
export const pause = () => { if (state.playing) set(paused()); };
// What is heard is set by ear, so a change to it leaves the shot playing. Any other change is made to a frame that stands still.
export const stillFor = (path?: Path) => { if (path?.[0] !== "music" && path?.[0] !== "clicks") pause(); };
export function seekFrame(frame: number) {   // of the film
  settle();
  if (Number.isFinite(frame)) set({ ...stand(state.whole, momentOf(state.whole, frame)), playing: false });
}
export function goToKey(i: number, scene = state.scene) {
  settle();
  const key = scenesOf(state.whole)[scene].keys[i];
  if (key) set({ scene, time: key.t, playing: false });
}
export function stepKey(direction: 1 | -1) {   // also to the stops of the cursor
  const { whole, scene, time } = state, all = scenesOf(whole), timesOf = (shot: Shot) => [...shot.keys, ...clicksIn(state, shot), ...restsIn(state, shot)].map((k) => k.t).sort((a, b) => a - b);
  const here = timesOf(all[scene]), next = all[scene + direction], t = direction > 0 ? here.find((t) => t > time + 1e-4) : here.findLast((t) => t < time - 1e-4);
  settle();
  if (t !== undefined) set({ time: t, playing: false }); else if (next) set({ scene: scene + direction, time: timesOf(next).at(direction > 0 ? 0 : -1)!, playing: false });
}
export const togglePlay = () => { settle(); set({ playing: !state.playing, ...paused(), pick: null, hover: null }); };

// ---------- the pose at the playhead ----------
// What the camera can be set to, by hand or by typing, with the page at an angle.
export const rangeOf = (angle: number) => ({ width: [300, 2400] as Point, roll: [-90, 90] as Point, ...rangesAt(angle) });
// The same for the camera as it stands: no lower than it still sees the page from there. A value that is already beyond
// them does not jump when it is taken hold of.
export function rangeFrom(name: keyof ReturnType<typeof rangeOf>, from: number): Point {
  const angle = angleOf(state.shot), [low, high] = rangeOf(angle)[name];
  return [Math.min(name === "pitch" ? seen(angle, poseNow(state).yaw, low) : low, from), Math.max(high, from)];
}

// The key under the playhead, or -1. While the shot plays there is none: they go by too fast to be edited.
export const keyNow = (s: State) => (s.playing ? -1 : keyAt(s.shot, s.time));

let poseOf: (shot: Shot, time: number) => Pose;
export const followCamera = (f: typeof poseOf) => { poseOf = f; };

// A key need not hold every value: each one runs through the keys that have it. So changing the focus between two keys
// adds a key for the focus alone, and the camera's path stays exactly as it was.
// Every scene has at least one key for each of these. Without a roll the camera is level.
const VALUES = ["at", "focus", "width", "yaw", "pitch", "fstop"] as const, ALL = [...VALUES, "roll"] as const;
export const holds = (k: Key) => ALL.filter((v) => k[v] !== undefined);
// What a key says about a value. As the engine reads it, one that says all else about the camera means that it is level.
const said = (k: Key, name: keyof Key): unknown => (name === "roll" && (["at", "width", "yaw", "pitch"] as const).every((v) => k[v] !== undefined) ? k.roll ?? 0 : k[name]);

// Every value at a moment, as a key would hold it. An aim or focus that stays on one element keeps its name.
export const valuesAt = (shot: Shot, time: number) => heldAt(shot, time, poseOf(shot, time));
// A key added at a moment holds nothing yet, and the camera passes through it as it was going. That goes for one before the
// first key or after the last one too, unless an eased move starts or ends there: that one comes to rest at its key anyway.
const newKey = ({ keys }: Shot, t: number): Key => {
  const before = keys.findLast((k) => k.t < t), after = keys.find((k) => k.t > t);
  if (before && after) return { t, ease: before.ease === "linear" ? "linear" : "pass" };
  return { t, ...(!(before ? keys.findLast((k) => k.ease !== "pass") : after)?.ease && { ease: "pass" }) };
};
// How the camera leaves the key at the playhead: a key on the way belongs to the move that began before it.
export const moveNow = (s: State) => { const key = s.shot.keys[keyNow(s)]; return key && allKeys(s.shot).findLast((k) => k.t <= key.t && k.ease !== "pass")?.ease; };

export type PoseNow = Held & { t: number; ease?: Ease; roll: number };
let live: { shot: Shot; time: number; pose: PoseNow } | null = null;
export function poseNow(s: State): PoseNow {
  const { shot, time } = s, key = shot.keys[keyNow(s)], t = key ? key.t : timeOf(frameOf(shot, time), shot.fps);
  if (live?.shot !== shot || live.time !== t) {
    const pose = { roll: 0, ...valuesAt(shot, t), ...(key ?? { t }) };
    live = { shot, time: t, pose: { ...pose, pitch: seen(angleOf(shot), pose.yaw, pose.pitch) } };
  }
  return live.pose;
}
const withKey = (shot: Shot, key: Key): Shot => { const i = shot.keys.findIndex((k) => k.t > key.t), at = i < 0 ? shot.keys.length : i; return { ...shot, keys: [...shot.keys.slice(0, at), key, ...shot.keys.slice(at)] }; };

export const read = (s: State, path: Path): unknown => (path[0] === "page" ? valueOnPage(s, path[1] as string, { ...pageNow(s).vars, ...s.waiting[s.shot.plate.dir]?.values }) : path[0] === "key" ? poseNow(s)[path[1] as keyof Key] : valueIn(s.shot, path));
// What the shot itself holds there: undefined for a value the key at the playhead leaves alone, and between keys.
const held = (s: State, path: Path): unknown => { if (path[0] === "page") return read(s, path); const key = s.shot.keys[keyNow(s)]; return path[0] === "key" ? key && said(key, path[1] as keyof Key) : valueIn(s.shot, path); };
export const isHeld = (s: State, path: Path) => held(s, path) !== undefined;
export const songIn = (s: State): Song | null => { const heard = s.shot.music && s.songs[s.shot.music.file]; return heard && !("problem" in heard) ? heard : null; };
// A song as it comes in.
export const asAdded = (file: string, { bpm, firstBeat }: Song): Music => ({ file, start: 0, volume: 1, fadeOut: 0.5, bpm, firstBeat });
// The same as it was last saved or, on a new key or song, as it was added. This is what Reset gives back.
export function origin(s: State, path: Path): unknown {
  const { music } = s.shot, song = songIn(s);
  if (path[0] === "music" && music && music.file !== s.saved.music?.file) return (song ? asAdded(music.file, song) : music)[path[1] as keyof Music];
  if (path[0] === "field") return valueIn(s.saved as Shot, path) ?? PLACED[path[1] as keyof typeof PLACED];
  if (path[0] === "clicks" && path[1] === "volume") return valueIn(s.saved as Shot, path) ?? CLICK_VOLUME;
  if (path[0] === "plate" || path[0] === "pageAngle" || path[0] === "light") return valueIn(savedScene(s) ?? s.shot, path);   // a new scene has nothing to go back to
  if (path[0] === "page") return valueOnPage(s, path[1] as string, pageIn(s, (savedScene(s) ?? s.shot).plate.dir)?.vars);
  if (path[0] !== "key") return valueIn(s.saved as Shot, path);
  const key = s.shot.keys[keyNow(s)];
  return key && said(origins.get(idOf(key))!, path[1] as keyof Key);
}
export const isChanged = (s: State, path: Path) => !same(held(s, path), origin(s, path));
export const reset = (path: Path) => { settle(); stillFor(path); edit(path, origin(state, path)); };

// ---------- edits and history ----------
// One undo step per gesture: whatever happens between beginGesture and endGesture. A "drag" lasts as long as the
// pointer is down. A "held" one (a key kept down, a pinch, the colour picker) also ends when anything else happens.
const HISTORY = 200;
type Gesture = { kind: "drag" | "held"; waiting: State["waiting"]; whole: AnyShot; shot: Shot; at: Here; added: number; end: number; edge?: "start" | "end"; by?: number };   // added, end: the ids of the keys it made; edge, by: which end of the scene the arrow keys move, and how far by now
let gesture: Gesture | null = null, resting = 0;

export const isDragging = () => gesture?.kind === "drag";
export function beginGesture(kind: Gesture["kind"] = "drag", path?: Path) {   // path: what it is about to change
  if (kind === "drag") settle();
  if (gesture) return;
  stillFor(path);   // on the frame that is on screen
  const { whole, shot, waiting } = state;
  gesture = { kind, waiting, whole, shot, at: momentNow(state), added: 0, end: 0 };
}
export const settle = () => { if (gesture?.kind === "held") endGesture(); };
export const settleAfter = (ms: number, rested: () => void) => { clearTimeout(resting); resting = window.setTimeout(() => { rested(); settle(); }, ms); };
export const isSettling = () => resting > 0;

const step = (before: AnyShot, after: AnyShot, from: Here, to: Here): Partial<State> => ({ past: [...state.past, { before, after, from, to }].slice(-HISTORY), future: [] });
export function endGesture() {
  const g = gesture;
  gesture = null; clearTimeout(resting); resting = 0;
  if (!g) return;
  if (state.whole !== g.whole) asStep(g);
  if (state.waiting !== g.waiting) refilm();
}
function asStep(g: Gesture) {
  const keys = state.shot.keys.filter((k) => holds(k).length), whole = keys.length < state.shot.keys.length ? wholeWith({ ...state.shot, keys }) : state.whole;   // a key that holds nothing goes
  if (same(whole, g.whole)) return set({ whole: g.whole, ...stand(g.whole, state) });   // it came back to where it began: no step to undo, no key left behind
  const to = stand(whole, state), added = keys.find((k) => idOf(k) === g.added);
  set({ whole, ...to, ...step(g.whole, whole, g.at, to) });
  if (added) toast({ id: "key", text: `Keyframe added at ${seconds(startNow(state) + added.t)}` });
}
// Escape in the middle of a drag: as if it had never begun.
export function cancelGesture() {
  const g = gesture;
  if (g) set({ whole: g.whole, waiting: Object.fromEntries(Object.entries(g.waiting).filter(([dir]) => state.waiting[dir])), ...(!state.playing && g.at) });   // a page that couldn't be filmed since then isn't waited for again
  endGesture();
}

// The film with the scene on screen changed to this. What all scenes share comes from it too.
const wholeWith = (shot: Shot): AnyShot => ("scenes" in state.whole ? withScenes(shot, state.whole.scenes.map((s, i) => (i === state.scene ? shot : s))) : shot);
// Every change to a scene goes through here. One the camera could not follow never gets in.
const sound = ({ keys, duration }: Shot) => duration > 0 && VALUES.every((v) => keys.some((k) => k[v] !== undefined))
  && keys.every((k, i) => Object.values(k).every((v) => typeof v !== "number" || Number.isFinite(v)) && (!i || k.t > keys[i - 1].t));
function apply(shot: Shot, time = state.time) {
  if (sound(shot)) set({ whole: wholeWith(shot), time: rest(shot, time) });
}
// A change to the list of scenes, and where the playhead stands after it.
export function rearrange(whole: AnyShot, at: Here) {
  beginGesture();
  set({ whole, ...stand(whole, at), pick: null, hover: null });
  endGesture();
}
export const changeTo = (whole: AnyShot) => rearrange(meet(whole, state.whole), state);   // one that comes from outside, whose keys nobody has met
export function edit(path: Path, value: unknown) {
  if (typeof value === "number" && !Number.isFinite(value)) return;
  if (value === 0 && path[1] === "falloff") value = undefined;   // a shot that says nothing about it has none
  if (!gesture) { beginGesture("drag", path); edit(path, value); return endGesture(); }
  if (same(read(state, path), value)) return;
  if (path[0] === "page") {
    const { dir } = state.shot.plate, name = path[1] as string, was = state.waiting[dir];
    return set({ waiting: { ...state.waiting, [dir]: { ...was, values: { ...was?.values, [name]: asCss(controlOf(state, name), value) } } } });
  }
  if (path[0] === "pageAngle") return tip(value as number);
  if (path[0] === "light") return setLight({ ...state.shot.light, [path[1]]: value });
  if (path[0] === "cursor") return setCursor({ ...state.shot.cursor, [path[1]]: value });
  if (path[1] === "pitch") value = seen(angleOf(state.shot), poseNow(state).yaw, value as number);
  if (path[0] !== "key") return apply(withValue(state.shot, path, value));
  let { shot } = state, i = keyNow(state);
  if (i < 0) { const key = known(newKey(shot, poseNow(state).t)); gesture.added = idOf(key); shot = withKey(shot, key); i = shot.keys.indexOf(key); }
  if (path[1] === "t") return moveTo(i, value as number);
  // Back at the value it had by itself, a value the key did not hold before is let go of again.
  const name = path[1] as (typeof ALL)[number], key = shot.keys[i], was = gesture.shot.keys.find((k) => idOf(k) === idOf(key));
  const loose = ALL.includes(name) && was?.[name] === undefined && same(value, valuesAt(gesture.shot, key.t)[name] ?? 0), level = name === "roll" && value === 0 && said({ ...key, roll: undefined }, name) === 0;
  const next = withValue(shot, ["keys", i, name], loose || level ? undefined : value), { roll } = valuesAt(gesture.shot, key.t);
  // With this the key may say all else about the camera, which would make a leaning one level. So it says how it leans too.
  const leans = name !== "roll" && roll && said(key, "roll") === undefined && said(next.keys[i], "roll") === 0;
  apply(leans ? withValue(next, ["keys", i, "roll"], roll) : next, key.t);
}
// A light that is as it would be by itself is left out.
function setLight({ at, size }: NonNullable<Shot["light"]>) {
  const { light: _, ...shot } = state.shot, own = size !== undefined && size !== lightSize(shot);
  apply(at || own ? { ...shot, light: { ...(at && { at }), ...(own && { size }) } } : shot);
}
// The same goes for the cursor.
function setCursor({ size, hidden }: NonNullable<Shot["cursor"]>) {
  const { cursor: _, ...shot } = state.shot, own = size !== undefined && size !== CURSOR;
  apply(own || hidden ? { ...shot, cursor: { ...(own && { size }), ...(hidden && { hidden }) } } : shot);
}
// The page leans back, or comes up again. As long as nothing else is done to its keys, each angle is worked out from how
// they were before, so tipping it back brings everything back.
let tipping: { from: Shot; keys: Key[] } | null = null;
function tip(angle: number) {
  const { keys: now, cut: _, pageAngle: __, ...shot } = state.shot, from = tipping?.keys === now ? tipping.from : state.shot, { keys, cut, pageAngle } = tipped(from, angle);
  tipping = { from, keys };
  apply({ ...shot, ...(pageAngle !== undefined && { pageAngle }), keys, ...(cut && { cut }) });
}
function travel(s: Step, to: "before" | "after", patch: Partial<State>) {
  const whole = s[to], heard = same({ ...s.before, music: 0, clicks: 0 }, { ...s.after, music: 0, clicks: 0 });   // only what is heard changes: the playhead stays, or goes on playing
  set({ whole, ...(!heard && { ...stand(whole, to === "before" ? s.from : s.to), playing: false }), ...patch });
}
export function undo() {
  settle(); for (const id of ["key", "music", "scene"]) dismiss(id);   // their Undo is for what this may take back
  const last = state.past.at(-1), waits = Object.keys(state.waiting).find((dir) => state.waiting[dir].past === state.past);
  if (waits && !gesture) { const { [waits]: _, ...waiting } = state.waiting; return set({ waiting }); }   // nothing was changed since: what is being filmed is the last thing that was done
  if (last && !gesture) { travel(last, "before", { past: state.past.slice(0, -1), future: [last, ...state.future] }); tell("Undone"); }
}
export function redo() {
  settle();
  const [next, ...future] = state.future;
  if (next && !gesture) { travel(next, "after", { past: [...state.past, next], future }); tell("Redone"); }
}

// ---------- keys ----------
// The frames a key may stand on: at least one away from its neighbours.
function room(shot: Shot, i: number): [number, number] {
  const { keys, fps } = shot;
  return [i ? frameAt(keys[i - 1].t, fps) + 1 : 0, i < keys.length - 1 ? frameAt(keys[i + 1].t, fps) - 1 : framesOf(shot)];
}
// The same as the earliest and latest time for the key at the playhead, in whole hundredths where there is one.
export function timeRoom(s: State): [number, number] {
  const i = keyNow(s), { fps } = s.shot;
  if (i < 0) return [0, s.shot.duration];
  const [from, to] = room(s.shot, i).map((f) => timeOf(f, fps)), a = Math.ceil(from * 100 - 1e-6) / 100, b = Math.floor(to * 100 + 1e-6) / 100;
  return a <= b ? [a, b] : [from, to];
}
function moveTo(i: number, t: number) {
  const { shot } = state, { fps } = shot, [from, to] = room(shot, i), frame = frameAt(t, fps);
  if (from > to) return;
  const time = frame < from ? timeOf(from, fps) : frame > to ? timeOf(to, fps) : Math.min(Math.max(t, 0), Math.max(shot.duration, timeOf(to, fps)));
  apply(withValue(shot, ["keys", i, "t"], time), time);
}
// Move a key to a frame. The playhead goes with it.
export const moveKey = (i: number, frame: number) => { if (Number.isFinite(frame)) moveTo(i, timeOf(Math.max(0, frame), state.shot.fps)); };
export function nudgeKey(frames: number) {
  const i = keyNow(state);
  if (i < 0) return;
  beginGesture("held");   // a key kept down is one step to undo
  moveKey(i, Math.round(state.shot.keys[i].t * state.shot.fps) + frames);
}
export function addKey(time = state.time) {
  settle();
  if (!Number.isFinite(time)) return;
  set({ time: rest(state.shot, Math.max(0, time)), playing: false });
  if (keyNow(state) >= 0) return;
  beginGesture();
  const { shot } = state, { t } = poseNow(state);
  apply(withKey(shot, known({ ...newKey(shot, t), ...valuesAt(shot, t) })), t);   // it holds the whole pose, so nothing moves here later
  endGesture(); tell("Keyframe added");
}
export function deleteKey() {
  settle();
  const i = keyNow(state), gone = state.shot.keys[i], others = state.shot.keys.filter((k) => k !== gone);
  if (!gone) return;
  if (!others.length) return toast({ id: "key", text: "A scene needs at least one keyframe" });
  // A value that only this key held goes to its neighbour, so the picture keeps it.
  const only = Object.fromEntries(VALUES.filter((v) => !others.some((k) => k[v] !== undefined)).map((v) => [v, gone[v]]));   // but not its roll: without one the camera is level
  others[Math.max(0, i - 1)] = { ...others[Math.max(0, i - 1)], ...only };
  beginGesture();
  apply({ ...state.shot, keys: others });
  endGesture();
  const after = state.whole;
  toast({ id: "key", text: "Keyframe deleted", undo: () => {
    if (state.whole === after) return undo();
    const scene = sceneWith(state.whole, others), shot = scenesOf(state.whole)[scene];   // other edits came later: keep them, and put the key back
    if (!shot || gone.t > shot.duration || shot.keys.some((k) => frameAt(k.t, shot.fps) === frameAt(gone.t, shot.fps))) return toast({ id: "key", text: "Couldn’t bring the keyframe back. Its spot is taken or no longer in the scene." });
    set({ scene, time: gone.t, playing: false });
    beginGesture(); apply(withKey(shot, gone), gone.t); endGesture();
  } });
}

// ---------- trimming ----------
// The scene on screen from one of its frames to another (cut.js), always worked out from the scene as it was before the
// drag, so dragging back brings everything back.
function trimTo(from: number, to: number, g: Gesture, time: number) {
  const shot = cut(g.shot, from, to, pageNow(state).marks);
  apply({ ...shot, keys: shot.keys.map((k) => (idOf(k) ? k : known(k, g.end ||= ++count))) }, time);
}
const LEAST = 6;   // frames, the shortest a scene gets by pulling at its ends
// Where an end of a scene can go, in frames from where it is. A page that moves has nothing before what was filmed.
export function trimRoom(s: State, edge: "start" | "end", shot = s.shot): [number, number] {
  const { distinct } = s.data!.pages.find((p) => p.plate === shot.plate.dir)!, long = framesOf(shot), [low, high] = reach(shot, distinct.length > 1), most = Math.max(0, long - LEAST);
  return edge === "start" ? [low, most] : [-most, high - long];
}
// by: frames from where the end was when the drag began. The picture shows the frame that is there.
export function trim(edge: "start" | "end", by: number) {
  if (!gesture) return;
  const { shot } = gesture, long = framesOf(shot), [low, high] = trimRoom(state, edge, shot), to = Math.min(Math.max(by, low), high);
  if (edge === "start") trimTo(to, long, gesture, 0); else trimTo(0, long + to, gesture, (long + to - 1) / shot.fps);
}
export function nudgeEdge(edge: "start" | "end", frames: number) {
  if (gesture?.edge !== edge) settle();
  beginGesture("held");
  const g = gesture!, [low, high] = trimRoom(state, edge, g.shot);
  g.edge = edge; g.by = Math.min(Math.max((g.by ?? 0) + frames, low), high);
  trim(edge, g.by);
}

// ---------- picking ----------
export const startPick = (pick: Pick) => { settle(); set(state.pick === pick ? { pick: null, hover: null } : { pick, hover: null, compare: null, ...paused() }); };
export const cancelPick = () => set({ pick: null, hover: null });
export function choose(ref: Ref) {
  if (!state.pick) return;
  edit(["key", state.pick], ref);
  cancelPick();
}

// ---------- talking to the server ----------
// A film's calls and files lie under the address of its page, so they always name their film.
export const FILES = new URL("film/", location.href).pathname;
export async function request(method: string, path: string, body?: unknown, how: RequestInit = {}): Promise<Response> {
  const file = body instanceof File, headers = { "x-film": encodeURIComponent(state.data!.folder), ...(body !== undefined && !file && { "content-type": "application/json" }) };
  const res = await fetch(`api/${path}`, { ...how, method, headers, ...(body !== undefined && { body: file ? body : JSON.stringify(body) }) })
    .catch(() => { throw new Error("The studio has stopped"); });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `The studio answered ${res.status}`);
  return res;
}
export const api = async (method: string, path: string, body?: unknown, how?: RequestInit): Promise<any> => (await request(method, path, body, how)).json();
export const sentence = (s: string) => `${s.replace(/^[a-z]+(?=[ ']|$)/, (w) => w[0].toUpperCase() + w.slice(1)).replace(/[.\s]+$/, "")}.`;   // a file's name keeps its small letter
export const failed = (id: string, what: string) => (e: Error) => { if (state.away !== "stopped") toast({ id, text: `${what} ${sentence(e.message)}`, error: true }); };   // that the studio has stopped is on the page already

// ---------- panels ----------
export function openPanel(panel: "takes" | "render") {
  settle();
  if (state.panel === panel) return closePanel();
  set({ panel, pick: null, hover: null, ...(panel === "render" && paused()) });
}
export function closePanel() { settle(); if (state.panel) set({ panel: null }); }

// ---------- takes ----------
// One take is always open. It is what is on screen, and what is saved goes into it and into shot.json alike. The server
// sends the list after every change, to every page.
export const takeNow = (s: State) => s.takes.find((t) => t.n === s.take)!;
// Where to go when this one is deleted: the one made before it, else the one after. None for the last one.
export const besideTake = (s: State, n: number) => { const all = s.takes.filter((t) => t.n === n || t.shot && fits(t.shot)), i = all.findIndex((t) => t.n === n); return all[i + 1] ?? all[i - 1]; };
const setTakes = (told: Take[]) => {
  const takes = told.map((t) => { const was = state.takes.find((w) => w.n === t.n); return t.shot && was?.shot && same(t.shot, was.shot) ? { ...t, shot: was.shot } : t; });   // the same film stays the same object, so its picture isn't drawn again
  set({ takes: takes.some((t) => t.n === state.take) ? takes : [...takes, takeNow(state)].sort((a, b) => b.n - a.n) });   // deleted in another window: it stays until this one hears what is open now
};
const left = new Map<number, { whole: AnyShot; past: Step[]; future: Step[] }>();   // those that were open before, with their steps to undo

// Another take comes on screen, or what someone else has made of this one. The playhead stays where it is, if it can.
function show(n: number, shot: AnyShot, version: string) {
  if (!fits(shot)) { going = true; return location.reload(); }   // other frames and other elements. Nothing is lost by it: it is all saved
  endGesture();
  const { take, whole: was, saved, past, future } = state, other = n !== take, known = other ? left.get(n) : undefined, back = known && same(known.whole, shot) ? known : null;
  const whole = same(was, shot) ? was : back?.whole ?? meet(shot, other ? undefined : saved), to = other ? standIn(whole, was, state) : stand(whole, state);
  if (other) { left.set(take, { whole: was, past, future }); for (const id of ["key", "music", "scene", "agent-change"]) dismiss(id); }   // their Undo was meant for the one that is left
  remember(whole);
  set({ take: n, saved: whole, whole, version, theirs: false, ...to, ...(whole !== was && { pick: null, hover: null }),
    ...(other && { waiting: {} }), ...(other ? { past: back?.past ?? [], future: back?.future ?? [] } : whole !== was && step(was, whole, momentNow(state), to)) });
}
// The one that is left is saved on the way.
export async function openTake(n: number) {
  const take = state.takes.find((t) => t.n === n);
  if (n === state.take) return set({ compare: null });
  if (take?.shot) { await filmed(); await put({ to: n }); }
}
export const newTake = () => put({ to: "new" });
export async function changeTake(take: Take, change: { name?: string; circled?: boolean }) {
  if (take.loose && !await put()) return;   // it needs a file to have a name in
  await api("PATCH", `takes/${take.n}`, change).then(({ takes }) => setTakes(takes)).catch(failed("takes", "Couldn’t change the take."));
}
export async function deleteTake(take: Take) {
  const beside = take.n === state.take ? besideTake(state, take.n) : null;
  if (beside === undefined || beside && !await put({ to: beside.n })) return;
  await api("DELETE", `takes/${take.n}`).then(({ takes }) => {
    setTakes(takes);
    toast({ id: "take", text: `${take.name} deleted`, ms: 12000, undo: () => {   // longer: nothing else brings it back
      api("POST", `takes/${take.n}/restore`).then(({ takes }) => { setTakes(takes); if (beside) return openTake(take.n); }).catch(failed("takes", "Couldn’t bring the take back."));
    } });
  }).catch(failed("takes", "Couldn’t delete the take."));
}

// ---------- comparing them ----------
export const chosenOf = (s: State) => s.takes.filter((t) => t.shot && s.chosen.includes(t.n));
export const openCompare = () => { closePanel(); set({ compare: chosenOf(state).length > 1 ? "chosen" : "all", pick: null, hover: null }); };
export const closeCompare = () => set({ compare: state.compare === "chosen" ? "all" : null });   // one step back

export function renameFilm(name: string) {
  const was = state.data!.film, show = (film: string) => set({ data: { ...state.data!, film } });
  show(name);
  return api("PATCH", "film", { name }).catch((e) => { show(was); failed("film", "Couldn’t rename the video.")(e); });
}

// ---------- rendering ----------
export const startRender = async (kind: Kind, frame: number | null, score: boolean, tag: boolean) => {
  await filmed();   // a value of the page that has just been changed belongs in it
  dismiss("render");
  set({ finished: null });
  return api("POST", "render", { shot: state.whole, kind, frame, score, tag }).catch(failed("render", "Couldn’t start the render."));
};
export const cancelRender = () => api("DELETE", "render").catch(failed("render", "Couldn’t stop the render."));
export const loadRendered = () => api("GET", "renders").then(({ files }) => set({ rendered: files })).catch(() => {});
export const reveal = (file: string) => api("POST", "reveal", { file }).catch(failed("render", "Couldn’t show the file."));
export const play = (file: string) => api("POST", "play", { file }).catch(failed("render", "Couldn’t play the file."));
export const copyPath = (path: string) => navigator.clipboard.writeText(path).then(() => toast({ id: "copied", text: "Path copied" }), () => toast({ id: "copied", text: path, error: true }));
function renderEnded(end: Partial<Finished> & { error?: string }) {
  const { file, error } = end;
  loadRendered();
  if (error) return toast({ id: "render", text: `The render failed. ${sentence(error)}`, error: true });
  if (!file) return;
  set({ finished: end as Finished });
  if (state.panel === "render" && !end.missed) return;   // the sheet shows it itself
  toast({ id: "render", text: end.missed ? "Couldn’t save to your renders folder, so the file is in the video’s folder." : `${file} is ready`, actions: [{ label: "Play", run: () => { dismiss("render"); play(file); } }, { label: "Show in Finder", run: () => { dismiss("render"); reveal(file); } }] });
}

// ---------- the file ----------
export const TAB = crypto.randomUUID();
let late: OnDisk | null = null;   // heard about while a save was on its way

export function openShot({ shot: opened, version, take, takes, ...data }: FilmData) {
  const whole = meet(opened);
  set({ status: "loading", missing: null, data, whole, scene: 0, saved: whole, version, take, takes });
}
let snap: (quality?: number) => string;
export const takePictures = (f: typeof snap) => { snap = f; };
// All there is to save. base: the shot.json it replaces. The server writes nothing when it finds another one there.
const onScreen = (quality?: number) => ({ take: state.take, shot: state.whole, frame: frameOf(state.whole, state), jpg: snap(quality), base: state.version, by: TAB, edited: hasEdits(state) });

// Saves the open take, and with `to` goes on to another one, or to a new copy of it. One after the other. Returns the
// name of the take that has what was on screen, or nothing when it is only here.
type How = { to?: number | "new"; base?: string; leaving?: boolean };
let turn: Promise<unknown> = Promise.resolve();
const put = (how: How = {}): Promise<string | undefined> => { const mine = turn.then(() => send(how)); turn = mine; return mine; };
async function send({ to, ...how }: How) {
  settle();
  if (state.status !== "ready") return;
  const { whole } = state, { name } = takeNow(state), edited = isEdited(state);
  let kept: string | undefined = name;
  set({ saving: true });
  try {
    const now = await api("PUT", "shot", { ...onScreen(), to, ...how });
    if (now.takes) setTakes(now.takes);
    const last = (now.saved ? typeof to === "number" : now.shot) ? await keepLast(whole) : undefined;
    set({ saving: false });
    if (!now.saved) {
      late = null; kept = last ?? now.kept;
      if (now.shot) load(now, !kept); else if (!kept) unreadable(now);
      const text = `${name} was changed elsewhere, so your edits are now in “${kept}”.`;
      if (kept && going) leaveNote(text); else if (kept) toast({ id: "disk", text, ms: 12000 });
    } else {
      dismiss("disk"); dismiss("save");
      if (now.take === state.take) { remember(whole); set({ saved: whole, version: now.version, theirs: false }); }
      else if (to === "new") {   // the one it comes from stays as it was saved, with the steps up to there. The copy has them all
        left.set(state.take, { whole: state.saved, past: state.past.slice(0, state.past.findLastIndex((s) => same(s.after, state.saved)) + 1), future: [] });
        remember(whole); set({ take: now.take, saved: whole, version: now.version, theirs: false, compare: null });
        toast({ id: "take", text: edited ? `Your edits are now in ${takeNow(state).name}. ${name} hasn’t changed.` : `${takeNow(state).name} is a copy of ${name}` });
      }
      else { const { shot } = state.takes.find((t) => t.n === now.take)!; show(now.take, shot!, now.version); set({ compare: null }); if (last) toast({ id: "take", text: `Your unsaved edits to ${name} are now in “${last}”.` }); }
      tell("Saved");
    }
  } catch (e) {
    set({ saving: false });
    failed("save", "Couldn’t save.")(e as Error);
    kept = undefined;
  }
  if (late) { const t = late; late = null; heard(t); }
  return kept;
}
const soon = () => new Promise((ok) => setTimeout(ok, 50));
// A value that waits for the page to be filmed belongs to this film as it is now, so nothing takes its place before that.
async function filmed() {
  if (!isWaiting(state)) return;
  toast({ id: "take", text: "Still recording the page…", ms: 60e3 });
  while (isWaiting(state)) await soon();
  dismiss("take");
}
// What was edited while the answer was on its way, before another film comes on screen in its place. The server has gone on
// from there by then and makes a take of it, whose name this returns.
async function keepLast(whole: AnyShot) {
  let kept: string | undefined;
  while (!same(state.whole, whole)) {
    while (gesture) await soon();
    whole = state.whole;
    const now = await api("PUT", "shot", { ...onScreen(), edited: true });
    if (now.takes) setTakes(now.takes);
    kept = now.kept;
  }
  return kept;
}
export async function save(base?: string) {
  settle();
  if (state.status !== "ready" || state.saving) return;
  if (!base && !state.theirs && !hasEdits(state)) await filmed();
  if (isEdited(state) || base) return put(base ? { base } : {});
}
const savedIn = (name: string, film = state.data!.film) => `Your edits to ${film} are saved in ${name}`;
// On the way to another page of the studio. Says whether it can be left.
export async function saveToLeave() {
  await filmed();
  for (let whole: AnyShot | undefined; hasEdits(state) && state.whole !== whole;) {   // once more for what is edited while it saves
    whole = state.whole;
    const kept = await put({ leaving: true });
    if (!kept) return false;
    leaveNote(savedIn(kept));
  }
  return true;
}

// The page goes, and nothing can wait for an answer. So the edits stay in the tab too, under the film's address, and the
// next page looks what has become of them. What is sent now may be 64 kB at most, so the picture is a plainer one.
type Left = { film: string; take: number; whole: AnyShot; version: string; waiting: State["waiting"]; told?: true };
const LEFT = "left ", SENT = 64e3, here = () => LEFT + location.pathname;
export function saveInPassing(there: boolean) {   // there: whether the studio is
  const { take, whole, version } = state, waiting = Object.fromEntries(Object.entries(state.waiting).map(([dir, { values, times }]) => [dir, { values, times }]));
  keepInTab(here(), JSON.stringify({ film: state.data!.film, take, whole, version, waiting } satisfies Left));
  if (there && hasEdits(state)) for (const quality of [0.6, 0.3, 0.1]) {
    const all = { ...onScreen(quality), leaving: true };
    if (new Blob([JSON.stringify(all)]).size < SENT) return void api("PUT", "shot", all, { keepalive: true }).catch(() => {});
  }
}
export const hasLeft = () => inTab(here()) !== null;
const takeWith = (takes: Take[], open: number, whole: AnyShot) => [takes.find((t) => t.n === open), ...takes].find((t) => t?.shot && same(t.shot, whole))?.name;
export async function tellLeft() {
  const note = fromTab(NOTE), mine = fromTab(here());
  if (note) toast({ id: NOTE, text: note, ms: 6000 });
  if (mine) {
    const { take, whole, version, waiting } = JSON.parse(mine) as Left, name = takeWith(state.takes, state.take, whole), waits = Object.keys(waiting).length > 0, { whole: was, takes } = state;
    if (name && !waits) toast({ id: NOTE, text: savedIn(name), ms: 6000 });
    else if (fits(whole)) {   // back on screen as they were. When the film is another one by now, the server hears of the version they were made on, as from a page that never went
      if (!name) { show(takes.some((t) => t.n === take) ? take : state.take, whole, version); set({ saved: was }); }
      if (waits) { set({ waiting }); refilm(); }
      toast({ id: "save", text: "Your unsaved edits are back. Save to keep them.", ms: 6000 });
    } else toast({ id: NOTE, text: "Couldn’t save your last edits. The page they were made on was removed.", error: true });
  }
  for (const name of namesInTab()) if (name.startsWith(LEFT) && name !== here()) {   // of another film, which this page can only ask about
    const left = JSON.parse(inTab(name) || "null") as Left | null;
    if (!left || left.told) continue;
    const { film, whole, waiting } = left, there = await fetch(`${name.slice(LEFT.length)}api/film`).then((r) => r.json()).catch(() => null);
    const take = !Object.keys(waiting).length && there?.takes && takeWith(there.takes, there.take, whole);
    if (take) fromTab(name); else keepInTab(name, JSON.stringify({ ...left, told: true }));
    toast({ id: NOTE, text: take ? savedIn(take, film) : `You have unsaved edits in ${film}. Open it in this tab to save them.`, ms: take ? 6000 : 12000 });
  }
}

function unreadable(theirs: OnDisk) {
  set({ theirs: !theirs.later });
  if (theirs.later) return toast({ id: "disk", text: "Changes made outside the studio aren’t ready yet" });
  toast({ id: "disk", text: "Couldn’t load changes made outside the studio", error: true, actions: [{ label: "Keep my version", run: () => { dismiss("disk"); save(theirs.version); } }] });
}
function load({ take, shot, version, by }: OnDisk & { by?: string }, say = true) {
  const other = take !== state.take, changed = !same(shot, state.whole);
  show(take, shot!, version); dismiss("save");
  if (going || !say) return;
  if (other) toast({ id: "disk", text: `${takeNow(state).name} was opened in another window` });
  else if (changed) toast({ id: "disk", text: `Updated with changes made ${by ? "in another window" : "outside the studio"}` });
}
function heard(theirs: OnDisk & { by?: string }, say?: boolean) {
  if (theirs.by === TAB || !theirs.version) return;
  if (state.saving) { late = theirs; return; }
  if (theirs.version === state.version && theirs.take === state.take) { if (state.theirs) { set({ theirs: false }); dismiss("disk"); } return; }
  if (!theirs.shot) return unreadable(theirs);
  if (isWaiting(state) && (theirs.take !== state.take || !fits(theirs.shot))) return void filmed().then(() => heard(theirs, say));
  if (hasEdits(state) && !same(theirs.shot, state.whole)) put(); else load(theirs, say);   // the server finds the other one there, and makes a take of the edits
}

// What else on the page wants to hear from the server. There is one line to it, so everything comes through here.
const others = new Map<string, (data: any) => void>();
export const onEvent = (name: string, f: (data: any) => void) => { others.set(name, f); };

let met = false;   // the server, since this page is here. What changed before that was still on its way when the page was asked for
export function followDisk() {
  const events = new EventSource(`api/events?by=${TAB}`), on = (name: string, f: (data: any) => void) => events.addEventListener(name, (e) => f(JSON.parse((e as MessageEvent).data)));
  const retry = () => { events.close(); setTimeout(followDisk, 2000); };
  on("hello", ({ folder, render, filming, coming, takes, ...shot }) => {
    if (folder !== state.data!.folder) { set({ away: "other film", render: null }); return retry(); }
    if (state.away) dismiss("save");
    set({ away: null, render, filming, coming });
    setTakes(takes); heard(shot, met); met = true;
  });
  on("render", (render) => set({ render }));
  on("render-end", renderEnded);
  on("filming", (filming) => set({ filming }));
  on("coming", (coming) => set({ coming }));
  on("filming-failed", ({ error, elsewhere }) => toast({ id: "filming", text: elsewhere ? "Couldn’t record the page’s animations. Ask your agent to record this scene again." : `Couldn’t record the page’s animations. ${sentence(error)} Reopen this video to try again.`, ms: 12000 }));
  on("plate", ({ pages }: { pages?: Page[] }) => { if (pages) { set({ data: { ...state.data!, pages: pages.map((p) => state.data!.pages.find((was) => same(was, p)) ?? p) } }); toast({ id: "filming", text: "The page’s animations are ready" }); } });   // the same page, now with its seconds
  on("takes", setTakes);
  on("shot", heard);
  for (const [name, f] of others) on(name, f);
  events.onerror = () => {   // the browser keeps trying by itself, unless it was turned away
    set({ away: "stopped", render: null, filming: null, coming: null });
    if (events.readyState === EventSource.CLOSED) retry();
  };
}

// What the tab keeps from one page to the next. The browser can refuse to, or have no room left. Then there is nothing
// under the name, or nothing in it, and nothing is said.
const NOTE = "note";   // here the page gone to finds what there is to say about the one that was left
function keepInTab(name: string, text: string) { try { sessionStorage.setItem(name, text); } catch { if (text) keepInTab(name, ""); } }
const inTab = (name: string) => { try { return sessionStorage.getItem(name); } catch { return null; } };
const fromTab = (name: string) => { const text = inTab(name); if (text !== null) sessionStorage.removeItem(name); return text; };
const namesInTab = () => { try { return Object.keys(sessionStorage); } catch { return []; } };
export const leaveNote = (text: string) => keepInTab(NOTE, text);
let going = false;
export const isGoing = () => going;
window.addEventListener("beforeunload", (e) => { if (!going && state.shot && isEdited(state)) e.preventDefault(); });
export const nothingLost = () => { going = true; };
// To another page of the studio, once nothing here can be lost by it.
export const goTo = (address: string) => { going = true; location.assign(address); };

// ---------- the page loads again while the studio is worked on (live.ts) ----------
// Everything that is being done, as a text, with so many steps to undo and to redo. The keys carry their numbers, so the steps still know which is which.
export function packUp(steps: number) {
  endGesture();
  const { whole, scene, saved, version, take, past, future, time, side, muted, markers, loop } = state;
  return JSON.stringify({ whole, scene, saved, version, take, past: past.slice(Math.max(0, past.length - steps)), future: future.slice(0, steps), time, side, muted, markers, loop }, (name, v) => (name === "keys" || name === "cut" ? v.map((k: Key) => ({ ...k, id: idOf(k) })) : v));
}
export function unpack(text: string) {
  const kept = JSON.parse(text, (name, v) => (name === "keys" || name === "cut" ? v.map(({ id, ...k }: Key & { id: number }) => { count = Math.max(count, id); return known(k as Key, id); }) : broughtOver(v)));
  remember(kept.saved);
  if (same(kept.whole, kept.saved)) kept.whole = kept.saved;
  set(kept);
}
