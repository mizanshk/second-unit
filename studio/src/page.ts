// What the agent's tools need from the page: the shot as it is on screen, and pictures. They are drawn by an engine of
// their own, so the picture on screen, and a hand that is working on it, are left alone.
import { createFilm, type AnyShot, type Box, type Film, type Scene, type Shot } from "../../engine/film.js";
import { placed, type Beside } from "../../engine/cut.js";
import { mark } from "../../engine/mark.js";
import { OWN, scenesOf } from "../../engine/scenes.js";
import { api, changeTo, FILES, getState, idOf, isDragging, keyNow, newKeys, onEvent, openTake, rearrange, same, savedScene, set, subscribe, takeNow, turnPage, undo, type Page, type State } from "./store";
import { film, smallSize } from "./stage";
import { dismiss, toast } from "./Toasts";

const WIDE = 960, AT_ONCE = 16, KEEP = 120e3;   // px; samples in one go; ms the engine is kept after the last picture

type Edit = { where: string; was: unknown; now: unknown };
// What is different from the saved film, value by value.
function unsaved(s: State): Edit[] {
  const list: Edit[] = [], all = scenesOf(s.whole), old = scenesOf(s.saved), gone = new Set(old), isObject = (v: unknown) => typeof v === "object" && v !== null && !Array.isArray(v);
  const compare = (where: string, a: any, b: any) => {
    for (const name of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])) {
      if (name === "keys" || name === "cut" || same(a?.[name], b?.[name])) continue;
      if (isObject(a?.[name]) && isObject(b?.[name])) compare(`${where}${name}.`, a[name], b[name]);
      else list.push({ where: where + name, was: a?.[name] ?? null, now: b?.[name] ?? null });
    }
  };
  const part = (shot: Shot, own: boolean) => Object.fromEntries(Object.entries(shot).filter(([name]) => OWN.includes(name) === own));
  compare("", part(old[0], false), part(all[0], false));   // what all scenes share
  all.forEach((shot, n) => {
    const saved = savedScene(s, shot), at = all.length > 1 ? `scene ${n + 1}, ` : "";
    if (!saved) return list.push({ where: `${at}new`, was: null, now: part(shot, true) });
    gone.delete(saved);
    compare(at, part(saved, true), part(shot, true));
    const was = new Map(saved.keys.map((k) => [idOf(k), k]));
    shot.keys.forEach((k, i) => {
      const before = was.get(idOf(k));
      was.delete(idOf(k));
      if (before) compare(`${at}key ${i + 1}, `, before, k); else list.push({ where: `${at}key ${i + 1}, new`, was: null, now: k });
    });
    for (const k of was.values()) list.push({ where: `${at}a key that was deleted`, was: k, now: null });
  });
  for (const shot of gone) list.push({ where: "a scene that was deleted", was: part(shot, true), now: null });
  return list;
}
async function onScreen() {
  while (isDragging()) await new Promise((ok) => setTimeout(ok, 100));   // the value the hand is on its way to
  const s = getState();
  if (s.status !== "ready") throw new Error("no video is open in the studio");
  return { film: s.data!.film, shot: s.whole, scene: s.scene, time: s.time, key: keyNow(s), edits: unsaved(s), take: s.take };
}

// Undo in this message is for that one step. Once something else is done or undone it would take back that instead, so it goes.
function tellOf(text: string) {
  toast({ id: "agent-change", text, undo });
  const { past } = getState(), stop = subscribe(() => { if (getState().past !== past) { stop(); dismiss("agent-change"); } });
}
// An agent outside the studio changes the shot on screen, which is the open take. from: that shot as it was told of it.
async function change({ shot, from, about }: { shot: AnyShot; from: AnyShot; about: string }) {
  await onScreen();
  if (!same(JSON.parse(JSON.stringify(getState().whole)), from)) throw new Error("the person has changed the shot since you read it. Read it again and keep what they changed");
  changeTo(shot);
  tellOf(about);
  return { shot: getState().whole };
}

// It has filmed a page. The scene comes in as a step of its own to undo and is shown at once, unless a hand is at work elsewhere.
async function scene({ scene, page, where, last }: { scene: Scene; page: Page; where: { after?: Beside | null; replace?: Beside; alone?: string }; last?: boolean }) {   // last: no other one is being filmed
  await film!.learn([page.plate]);
  await onScreen();
  const s = getState(), pages = [...s.data!.pages, page], made = placed(s.whole, { ...scene, keys: newKeys(scene.keys) }, where, (dir) => pages.find((p) => p.plate === dir)?.marks ?? {});
  if (!made) throw new Error("the scene to replace is not there any more. Read the shot again");
  set({ data: { ...s.data!, pages } });
  if (last) set({ coming: null });   // its place goes as it comes
  rearrange(made.film, s.playing || navigator.userActivation?.isActive ? { scene: s.scene + Number(!where.replace && made.at <= s.scene), time: s.time } : { scene: made.at, time: 0 });
  tellOf(`${scenesOf(made.film)[made.at].name ?? "The scene"} ${where.replace ? "was recorded again" : "was added"}`);
  return { shot: getState().whole, at: made.at };
}

// It has moved a click. The scenes on that page turn to the one with the click there.
async function other({ from, page, about }: { from: string; page: Page; about: string }) {
  await film!.learn([page.plate]);
  await onScreen();
  const s = getState();
  if (!scenesOf(s.whole).some(({ plate }) => plate.dir === from)) throw new Error("that page is not in the video any more. Read the shot again");
  set({ data: { ...s.data!, pages: [...s.data!.pages, page] } });
  turnPage(from, page.plate);
  tellOf(about);
  return {};
}

// It opens another take. The one on screen is saved on the way, as when the person does it, and one press goes back to it.
async function open({ n }: { n: number }) {
  const { take } = await onScreen();
  await openTake(n);
  if (getState().take === n && take !== n) toast({ id: "take", text: `${takeNow(getState()).name} is open`, undo: () => openTake(take) });
  return {};
}

// A little at a time while someone is looking, so nothing on the page waits for it. A page out of sight has no frames to wait for, but the
// browser still needs a turn: only between two turns does it hear that the graphics chip is done. A message comes sooner than a timer there.
const turn = new MessageChannel(), turns: ((v: unknown) => void)[] = [];
turn.port1.onmessage = () => turns.shift()?.(0);
const soon = () => new Promise<unknown>((ok) => { if (document.hidden) { turns.push(ok); return turn.port2.postMessage(0); } requestAnimationFrame(ok); setTimeout(ok, 200); });

const drawnAs = new Map<string, Page>();   // the pages the engine knows, each as it was. One filmed again is another
let engine: Film | null = null, leaving = 0, last: Promise<unknown> = Promise.resolve();
async function draw({ shot, scene = 0, times, small, marks }: { shot: AnyShot; scene?: number; times: number[]; small?: boolean; marks?: Box[][] }) {   // times: seconds into that scene; marks: for each of them, boxes of the page to outline
  clearTimeout(leaving);
  if (engine?.lost()) engine = null;
  const size = shot.size.map((v) => Math.round(v * WIDE / Math.max(...shot.size))) as [number, number];
  const pages = getState().data!.pages.filter((p) => scenesOf(shot).some(({ plate }) => plate.dir === p.plate)), stale = pages.some((p) => (drawnAs.get(p.plate) ?? p) !== p);
  if (engine && !stale) { await engine.setShot(shot); engine.setSize(...size); }
  else if (engine) await engine.load(shot, { baseUrl: FILES, plates: "proxy", size });
  else {
    const film = createFilm(document.createElement("canvas"));
    await film.load(shot, { baseUrl: FILES, plates: "proxy", size });
    engine = film;
  }
  for (const p of pages) drawnAs.set(p.plate, p);
  const jpgs: string[] = [];
  for (const [i, time] of times.entries()) {
    await engine.prepare({ scene, time }, "proxy");
    engine.begin({ scene, time });
    while (engine.step(AT_ONCE) < shot.lens.samples) await soon();
    while (engine.pending()) await soon();   // reading it any earlier would make the page wait for the graphics chip
    engine.present();
    jpgs.push(await picture(engine.canvas, small && smallSize(shot.size), marks && ((c) => mark(c, engine!.rig({ scene, time }), scenesOf(shot)[scene].plate, marks[i]))));
  }
  if (engine.lost()) throw new Error("the graphics are gone");
  leaving = window.setTimeout(() => { engine?.canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext(); engine = null; }, KEEP);   // it gives its memory back
  return { jpgs };
}
async function picture(from: HTMLCanvasElement, small?: number[] | false, over?: (c: CanvasRenderingContext2D) => void) {   // over: draws on top of a small one
  let to = from;
  if (small) {   // as the thumbnails of the takes are
    const [width, height] = small;
    to = Object.assign(document.createElement("canvas"), { width, height });
    const c = to.getContext("2d")!, k = Math.max(width / from.width, height / from.height), w = from.width * k, h = from.height * k;
    c.imageSmoothingQuality = "high";
    c.drawImage(from, (width - w) / 2, (height - h) / 2, w, h); over?.(c);
  }
  const jpg = await new Promise<Blob | null>((ok) => to.toBlob(ok, "image/jpeg", 0.88)), reader = new FileReader();   // unlike toDataURL, not on the page's own time
  return new Promise<string>((ok) => { reader.onload = () => ok((reader.result as string).split(",")[1]); reader.readAsDataURL(jpg!); });
}

const can: Record<string, (data: any) => Promise<object>> = { shot: onScreen, change, open, scene, other, draw: (data) => { const mine = last.then(() => draw(data)); last = mine.catch(() => {}); return mine; } };   // one picture after the other
onEvent("agent-ask", async ({ id, what, ...data }: { id: number; what: string }) => {
  const answer = await can[what](data).catch((e: Error) => ({ error: e.message, undrawn: what === "draw" && (getState().lost || engine?.lost()) }));   // undrawn: the renderer can still do it
  api("POST", "agent/answer", { id, ...answer }).catch(() => {});
});
onEvent("title", (film: string) => set({ data: { ...getState().data!, film } }));
