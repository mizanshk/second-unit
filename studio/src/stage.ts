// Keeps the canvas showing the store's shot at the store's time: a rough picture at once, then a finer one.
import { createFilm, type AnyShot, type Film, type Shot } from "../../engine/film.js";
import { momentOf, scenesOf } from "../../engine/scenes.js";
import { inTime } from "./music/sound";
import { afterTurn, isSetOpen, isTurning } from "./set/open";
import { api, FILES, followCamera, followDisk, frameOf, framesOf, getState, goTo, hasEdits, hasLeft, isDragging, isGoing, isSettling, isWaiting, momentNow, openShot, pageNow, pause, refilmed, saveInPassing, saveToLeave, set, settle, subscribe, TAB, takePictures, tellLeft, togglePlay, type FilmData, type Missing, type State } from "./store";

const DRAFT = 8, REFINE = 16, STILL_MS = 400, AHEAD = 10, AT_ONCE = 4, MAX_W = 1920, MAX_H = 1080;
const ROUGH = [0.66, 0.5], HURRY_MS = 150;   // how much of its size the picture is drawn at while it moves
// While it plays each picture gets as many samples as there is time for, since few of them make the blur shake. A count that
// turned out too slow is left alone for a while, or the picture would go back and forth between two of them.
const COUNTS = [2, 4, 8, 12, 16], FIRST = COUNTS.indexOf(DRAFT), CLIMB = 30, SLIPS = 3, SHUN_MS = 10_000, START_MS = 500;   // CLIMB in time: more samples. SLIPS too late: fewer, though not in the first START_MS

export let film: Film | null = null;

let raf = 0, done = false, stale = false, quiet = false, plate = "", version = 0, still = 0;
let playFrom = 0, playedFrame = -1, lastDraw = 0, level = FIRST, inARow = 0, slips = 0, shun = 0, started = 0;
let scale = 1, rough = 0, hurried = false, changed = 0, resting = 0;

// At rest nothing moves and the picture is as good as it gets. Whatever can wait is done then. When the film opens the first
// picture is enough, though it gets sharper yet: the row of stills is empty until then.
let rested = false, opened = false, onRest = () => {}, pictures = 0;   // pictures: how often one for behind the page has arrived
export const isAtRest = () => rested && !isDragging() && !isSettling();
export const whenAtRest = (f: () => void) => { onRest = f; };
export const picturesSeen = () => pictures;

const present = () => film!.present({ sharp: getState().sharp });
const unfetched = (e: Error) => { if (!getState().away && !swapping) console.error(e); };   // with the server gone, the notice says it
const wake = () => { raf ||= requestAnimationFrame(tick); };

// The picture on screen is out of date.
function invalidate() {
  stale = true; quiet = rested = false; version++;
  clearTimeout(still);
  if (!getState().playing) {
    still = window.setTimeout(sharpen, STILL_MS);
    const now = performance.now();
    if (isDragging() || now - changed < HURRY_MS) {   // under a moving hand speed matters more than detail
      hurried = true;
      clearTimeout(resting);
      resting = window.setTimeout(() => { hurried = false; stale = true; wake(); }, HURRY_MS);
    }
    changed = now;
  }
  wake();
}

// The view has rested: swap in the full plate. The picture on screen stays up until its replacement is finished.
async function sharpen() {
  if (plate === "full" || !film || isSetOpen() || stretch || getState().compare) return;   // in the corner of the set the small plate is enough
  const mine = version;
  await film.prepare(momentNow(getState()), "full").catch(unfetched);
  if (mine !== version) return;
  stale = quiet = true;
  wake();
}

function tick(now: number) {
  raf = 0;
  const s = getState();
  if (!film || s.status !== "ready") return;
  if (s.lost) return;
  if (swapping) return wake();   // the picture on screen stays until there is a page to draw again
  if (s.playing) return play(now);
  if (s.compare) return;   // nobody sees it
  if (stretch) return run(now);
  const total = s.shot.lens.samples, pending = film.pending();
  if (pending > 1 || (done && pending && !stale)) return wake();
  if (done) { done = false; if (!stale) return; }
  if (isTurning() && !stale) return wake();   // on the way to or from the set the picture stays as it is
  let count: number;
  if (stale) {
    stale = false;
    drawAt(hurried ? ROUGH[rough] : 1);
    plate = film.begin(momentNow(s), hurried ? DRAFT : 0);
    if (plate === "other" && film.loading() < AT_ONCE) film.prepare(momentNow(s), "proxy").catch(unfetched);   // or else when one of those arrives
    count = film.step(DRAFT);
    if (hurried) { present(); return set({ samples: count }); }   // the next change or the rest that follows goes on from here
  } else count = film.step(REFINE);
  if (!quiet || count === total) {
    present();
    if (count !== s.samples) set({ samples: count });
  }
  if (count === total) { rested = quiet || !opened || plate === "full" || isSetOpen(); opened = true; quiet = false; done = true; keepStill(); onRest(); }
  wake();
}

// Time follows the clock, so a slow machine drops frames and keeps the speed.
function play(now: number) {
  wake();
  const s = getState(), { whole } = s, { fps } = whole, frames = framesOf(whole);   // counted through the film, across its cuts
  if (playedFrame < 0) {   // half a frame in, so jitter in the clock can't skip or repeat one
    const at = frameOf(whole, momentNow(s));
    playFrom = now - ((at >= frames - 1 ? 0 : at) + 0.5) / fps * 1000;
    lastDraw = now;
  }
  const at = (now - playFrom) / 1000, led = inTime(now, at, fps);   // the music, while there is some to hear, leads the picture
  playFrom += (at - led) * 1000;
  if (!s.loop && Math.floor(led * fps) >= frames) return pause();   // on its last frame
  const frame = Math.floor(led * fps) % frames, late = now - lastDraw > 1500 / fps;
  if (frame === playedFrame || frame === playedFrame - 1) return;   // the music may set the clock back a little: the picture waits for it
  const behind = film!.pending() > 2;
  if (behind || late) {   // fewer samples first, then a smaller picture, which is kept for the next time
    inARow = 0;
    if (now - started > START_MS && ++slips >= SLIPS) {
      slips = 0; shun = now + SHUN_MS;
      if (level > FIRST || rough === ROUGH.length - 1) level = Math.max(0, level - 1); else rough++;
    }
    if (behind) return;
  } else if (++inARow >= CLIMB) {
    inARow = slips = 0;
    if (level < COUNTS.length - 1 && now > shun) level++;
  }
  playedFrame = frame; lastDraw = now;
  const there = momentOf(whole, frame);
  // A page that never stands still has more plates than can be read in time. The furthest ahead go first and only a few
  // at once: in a long line every one of them would come too late.
  for (let i = AHEAD; i && film!.loading() < AT_ONCE; i--) film!.prepare(momentOf(whole, (frame + i) % frames), "proxy").catch(() => {});
  if (s.compare) return set(there);
  drawAt(ROUGH[rough]);
  film!.begin(there, COUNTS[level]);
  const count = film!.step(COUNTS[level]);
  present();
  set({ ...there, samples: count });
}

// ---------- one move on its own ----------
// The picture runs through a stretch of the scene, again and again, while the playhead stays where it is. `at` hears how
// far it is, 0 to 1, at every tick. A stretch without length is one moment, held.
type Stretch = { from: number; to: number; at?: (u: number) => void };
const PAUSE = 400;   // ms at rest before and after each run
let stretch: Stretch | null = null, began = 0, drawn = -1, got = 0, fine = false;   // fine: it stands, and gets better from here on
export function tryOut(next: Stretch | null) {
  if (!next !== !stretch) began = 0;
  stretch = next; drawn = -1;
  if (getState().trying !== !!next) set({ trying: !!next });
  if (film && getState().status === "ready") invalidate();
}
function run(now: number) {
  wake();
  const { from, to, at } = stretch!, { scene, shot, samples } = getState(), { fps } = shot, long = (to - from) * 1000;
  began ||= now;
  const u = Math.min(1, Math.max(0, ((now - began) % (long + 2 * PAUSE) - PAUSE) / (long || 1)));
  at?.(u);
  if (film!.pending() > 2) return;
  const time = Math.floor((from + u * (to - from)) * fps + 1e-6) / fps;
  if (time !== drawn || stale) {
    stale = false; drawn = time;
    for (let i = 0; i <= AHEAD && time + i / fps <= to; i++) film!.prepare({ scene, time: time + i / fps }, "proxy").catch(() => {});
    film!.begin({ scene, time }, DRAFT);
    got = film!.step(DRAFT); fine = false;
  } else if (!fine) { fine = true; film!.begin({ scene, time }); got = film!.step(REFINE); } else if (got < shot.lens.samples) got = film!.step(REFINE); else return;   // at rest it gets finer
  present();
  if (got !== samples) set({ samples: got });
}

// The server films the seconds of the pages in the film, and stops with one that is not in it any more.
let asked = "";
function filmPages(s: State) {
  const pages = [...new Set(scenesOf(s.whole).map(({ plate }) => plate.dir))].sort();
  if (String(pages) === asked) return;
  asked = String(pages);
  api("POST", "filming", { pages, by: TAB }).catch(() => {});
}

// Everything but what is heard shows in the picture.
const looksSame = (a: Shot, b: Shot) => (Object.keys({ ...a, ...b }) as (keyof Shot)[]).every((k) => k === "music" || k === "clicks" || a[k] === b[k]);

subscribe((s, before) => {
  if (!film || s.status !== "ready") return;
  if (s.whole !== before.whole) film.setShot(s.whole);
  if (s.lost) return;
  if (s.sharp !== before.sharp && !quiet) present();
  if (s.saved !== before.saved) keepStill();
  const back = before.away && !s.away;
  if (back) asked = "";   // another studio by now, which knows nothing of this window
  if (back || s.whole !== before.whole) filmPages(s);
  if (s.past !== before.past) onRest();   // a drag that rested before it was let go of
  if (refilmed(s, before)) swapPlate();
  if (before.compare && !s.compare) { film.begin(momentNow(s)); film.step(DRAFT); present(); invalidate(); }   // at once, or it would show what was there before
  if (s.playing && !before.playing) {
    playedFrame = -1; inARow = slips = 0; started = performance.now(); if (rough && level > FIRST) { rough--; level = FIRST; } rested = false;
    clearTimeout(still);
    return wake();
  }
  if (!s.playing && (!looksSame(s.shot, before.shot) || momentNow(s) !== momentNow(before) || before.playing || (before.away && !s.away))) invalidate();
});

let full: [number, number] = [0, 0];
const sized = () => full.map((n) => Math.round(n * scale)) as [number, number];
function drawAt(next: number) { if (next !== scale) { scale = next; film!.setSize(...sized()); } }   // the caller draws right after, or the canvas would be empty

// Fit the canvas to its place on the page. A new size costs too much for the way to or from the set, so it waits.
// So does one of many in a row, while a panel slides or the window is dragged: the picture there is stretches until they end.
let last = 0;
export function resize(w: number, h: number, among = false) {
  const { view } = getState();
  if (among && w === view[0] && h === view[1]) return;
  set({ view: [w, h] });
  clearTimeout(last);
  if (among) last = window.setTimeout(() => resize(w, h), 80); else afterTurn(() => fit(w, h));
}
function fit(w: number, h: number) {
  if (!film || !w) return;
  const k = Math.min(devicePixelRatio * (isSetOpen() ? 2 : 1), MAX_W / w, MAX_H / h);   // finer than it shows in the corner of the set, so it can stand in for the large one on the way back
  full = [w * k, h * k];
  film.setSize(...sized());
  if (getState().status !== "ready" || getState().lost) return;
  film.begin(momentNow(getState())); film.step(DRAFT); present();   // now, or the page would show one empty frame
  invalidate();
}

// The pose at a time, in the scene on screen or in another one.
followCamera((shot, time) => {
  const now = getState();
  if (shot === now.shot) return film!.stateAt({ scene: now.scene, time });
  film!.setShot(shot);
  const pose = film!.stateAt(time);
  film!.setShot(now.whole);
  return pose;
});

// A take's picture is 480 px on its longer side, in the shape of the film.
export const smallSize = ([w, h]: readonly number[]) => [w, h].map((v) => Math.round(v * 480 / Math.max(w, h)));
// A small copy of the picture at the playhead, without the focus marks. One that isn't finished is drawn for it.
export function thumbnail(quality = 0.88) {
  const s = getState(), [width, height] = smallSize(s.shot.size);
  const none = s.lost || film!.lost(), small = Object.assign(document.createElement("canvas"), { width, height }), c = small.getContext("2d")!, from = none && nearest() || film!.canvas;
  const k = Math.max(width / from.width, height / from.height), w = from.width * k, h = from.height * k;
  if (!none && (stale || stretch || s.compare || s.samples < s.shot.lens.samples)) { film!.begin(momentNow(s)); film!.step(DRAFT * 2); drawn = -1; }
  if (!none) film!.present();
  c.imageSmoothingQuality = "high";
  c.drawImage(from, (width - w) / 2, (height - h) / 2, w, h);
  if (!none) present();
  return small.toDataURL("image/jpeg", quality).split(",")[1];
}
takePictures(thumbnail);
let nearest: () => HTMLCanvasElement | null = () => null;   // the still nearest to the playhead, for when the picture itself is gone
export const standIn = (f: typeof nearest) => { nearest = f; };

// On the way to the other films. Edits are saved first; when that fails, this page stays.
let leaving = false;
export async function leaveFor(address: string) {
  if (leaving || getState().away === "stopped") return;   // with the server gone there is nothing to go to, and the notice says so
  if (getState().status !== "ready") return location.assign(address);
  leaving = true;
  settle(); pause();
  if (await saveToLeave()) goTo(address);
  leaving = false;
}

// Left some other way: the browser's Back button, another address, a closed tab.
let heard = true;   // whether the server was there. Leaving cuts the line to it, so by the time the page goes it always seems to have stopped
window.addEventListener("beforeunload", () => { heard = !getState().away; });
window.addEventListener("pagehide", () => {
  settle();
  if (!isGoing() && film && getState().status === "ready" && (hasEdits(getState()) || isWaiting(getState()))) saveInPassing(heard);
});

// The list of videos shows the film as it is saved: a small copy of its first finished picture here, and of the one after each save.
let pictured: AnyShot | null = null;
function keepStill() {
  const { whole, saved, samples, playing } = getState();
  if (whole !== saved || whole === pictured || playing || samples < whole.lens.samples) return;
  pictured = whole;
  api("PUT", "still", { jpg: thumbnail() }).catch(() => {});   // it only looks out of date there
}

// The page has been filmed, and its frames lie where the still picture was. The shot, its edits and the playhead stay as they are.
let swapping = false;
export const isSwapping = () => swapping || getState().lost;
async function swapPlate() {
  if (getState().lost) { if (reviving) revive(reviving); return; }   // it reads all pages anew
  swapping = true; rested = false;
  try {
    await film!.load(getState().whole, { baseUrl: FILES, plates: "proxy", size: [film!.canvas.width, film!.canvas.height] });
    await meetPages(film!);
    film!.setShot(getState().whole);   // it may have been edited meanwhile
    await film!.prepare(momentNow(getState()), "proxy");
  } catch (e) { console.error(e); }
  swapping = false; pictured = null;
  invalidate();
  warm();
}
// The rest of the plate, ahead of need. A frame that can't be fetched costs only that frame.
async function warm() {
  const { scene, shot: { fps, duration, plate: { from = 0 } } } = getState(), times = pageNow(getState()).distinct.map((n) => n / fps - from).filter((t) => t >= 0 && t < duration);
  for (const time of times.slice(0, 32)) await film!.prepare({ scene, time }, "proxy").catch(() => {});
}
// All pages a shot can have here, so that every change of it is there at once.
const meetPages = (film: Film) => film.learn(getState().data!.pages.map((p) => p.plate));

// ---------- starting up ----------
declare global { interface Window { film?: FilmData & { missing?: Missing } } }
export async function boot() {
  try {
    if (hasLeft()) window.film = undefined;   // this page was asked for before the last one saved, so what the server put in it is a save behind
    const data = window.film ?? await (await fetch("api/film")).json() as FilmData & { missing?: Missing }; window.film = undefined;   // the server puts it in the page, so the first picture of that has the film's shape
    if (data.missing) {
      set({ status: "missing", missing: data.missing });
      window.setTimeout(boot, 2000);   // opens by itself once the command has been run
      return;
    }
    openShot(data);
  } catch {
    set({ status: "missing", missing: { kind: "stopped", title: "The studio has stopped", detail: "Run this in your terminal and this page will reopen.", commands: ["npx second-unit"] } });
    window.setTimeout(boot, 2000);
  }
}

const make = (canvas: HTMLCanvasElement) => createFilm(canvas, { onPlate: (_, kind) => { if (kind === "proxy" && plate === "other") invalidate(); },
  onBackground: (problem, shown) => { pictures++; set({ background: { ...getState().background, problem, shown } }); invalidate(); } });

// Called by the viewer once its canvas is on the page.
export async function openFilm(canvas: HTMLCanvasElement): Promise<void> {
  canvas.addEventListener("webglcontextlost", lose);
  try {
    film = make(canvas);
    const { whole, shot } = getState();
    await film.load(whole, { baseUrl: FILES, plates: "proxy", size: [16, 9] });
    await meetPages(film);
    await film.prepare(0, "proxy");
    if (film.lost()) throw new Error("the graphics are gone");
    set({ status: "ready" });
    tellLeft();
    resize(...getState().view);
    set({ time: shot.keys[0].t });
    if (getState().data!.pictured) pictured = whole;
    followDisk();
  } catch (e) {
    if (!film) return fail("Couldn’t show the video", "Reload the page to try again.");
    if (!film.lost()) return fail("The video can’t be opened", (e as Error).message);
    film.dispose();
    return await given(canvas) ? openFilm(canvas) : set({ surface: getState().surface + 1 });
  }
  filmPages(getState());
  if (location.hash === "#play") {   // a new film shows what it can do
    history.replaceState(null, "", location.pathname);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) togglePlay();
  }
  await warm();
}

// ---------- when the browser takes the graphics away ----------
// They crashed, or too much was drawing at once. Only the picture is gone then: the film, its edits and the playhead are
// here, and the film's own sums go on. The browser gives the graphics back after about a second. When it happened twice in
// a row that takes two minutes, and only a new canvas gets them. Then another film goes on where this one was.
let round = 0, reviving: HTMLCanvasElement | null = null;   // a new round with every loss and every return: whatever began before is over
function lose(e: Event) {
  e.preventDefault();   // or they would never come back
  if (getState().status !== "ready") return;   // still opening, which sees to it itself
  const mine = ++round, canvas = e.target as HTMLCanvasElement;
  rested = false; reviving = null;
  film!.dispose();
  set({ lost: true, soft: nearest() && `data:image/jpeg;base64,${thumbnail()}` });
  given(canvas).then((same) => { if (mine === round) same ? revive(canvas) : set({ surface: getState().surface + 1 }); });
}
// Whether it is this canvas that has its graphics back, or a new one that would get some.
const given = (canvas: HTMLCanvasElement) => new Promise<boolean>((ok) => {
  const done = (same: boolean) => { clearInterval(asking); ok(same); };
  const asking = setInterval(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (gl) { gl.getExtension("WEBGL_lose_context")?.loseContext(); done(false); }   // its memory back at once
  }, 3000);
  canvas.addEventListener("webglcontextrestored", () => done(true), { once: true });
});
export async function revive(canvas: HTMLCanvasElement) {
  if (!getState().lost) return;
  const mine = ++round, { width, height } = film!.canvas;
  reviving = canvas;
  canvas.addEventListener("webglcontextlost", lose);
  while (mine === round) {
    let next: Film | null = null;
    try {
      next = make(canvas);
      await next.load(getState().whole, { baseUrl: FILES, plates: "proxy", size: [width, height] });
      await meetPages(next);
      await next.setShot(getState().whole);   // it may have been edited meanwhile
      await next.prepare(momentNow(getState()), "proxy");
      if (mine !== round || next.lost()) return next.dispose();
    } catch {   // the studio is out of reach as well
      next?.dispose();
      await new Promise((ok) => setTimeout(ok, 1000));
      continue;
    }
    film = next; film.setShot(getState().whole); reviving = null;
    playedFrame = drawn = -1;
    set({ lost: false });
    resize(...getState().view);
    return void warm();
  }
}
const fail = (title: string, detail: string) => set({ status: "missing", missing: { title, detail, commands: [] }, playing: false });
(window as any).studio = { get state() { return getState(); }, get film() { return film; } };   // read by the checks
