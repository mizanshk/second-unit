// A film opens on one still picture of its page. When its recipe asks for more, the page's seconds are filmed here, in the
// background and beside that picture, and then take its place. The shot does not change by it, so no edit can be lost.
import { renameSync } from "node:fs";
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import { basename, dirname, join, resolve } from "node:path";
import { isHere } from "../../engine/capture/open.mjs";
import { PLATES, platesOf, short } from "./film.mjs";
import { siteIn } from "./folders.mjs";
import { capture, trouble } from "./make.mjs";
import { readRecipe, writeRecipe } from "./profile.mjs";
import { run, sweep, unfinished } from "./run.mjs";
import { sameElements, samePage } from "./same.mjs";

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
let last = Promise.resolve();   // one page at a time, however many films are open

export function filmings(film, { send, rendering, inTurn, plateNow }) {
  let job = null;   // { done, total, plate, stop }
  const windows = new Map();   // by window, the pages it shows. Those of new scenes shot.json names only once it has been saved
  const now = () => job && { done: job.done, total: job.total };
  const failed = new Map();   // by plate, why its seconds aren't there
  let { promise: over, resolve: ring } = Promise.withResolvers();   // the end of the next one
  const shown = async () => new Set([...platesOf(film, await readJson(join(film, "shot.json"))), ...[...windows.values()].flat()]);

  // The recipe of a plate, if it asks for more than the one picture that is there.
  async function asksMore(at) {
    const { frames } = await readJson(join(at, "events.json"));
    if (frames === 1) for (const f of await readdir(join(film, "capture"))) {
      const file = join(film, "capture", f), recipe = await readRecipe(file).catch(() => null);
      if (recipe?.out && resolve(film, "capture", recipe.out) === at && Math.round(recipe.duration * (recipe.fps ?? 60)) > 1) return { file, recipe, plate: at };
    }
    return null;
  }
  async function wanted(tried) {   // the first of them
    for (const at of await shown()) {
      sweep(dirname(at), `${basename(at)}.filming`);
      const found = !tried.includes(at) && await asksMore(at);
      if (found) return found;
    }
    return null;
  }
  // The same for all of them, by plate folder: how far it is, or why it stopped.
  async function left() {
    const list = {};
    for (const at of await shown()) if (await asksMore(at).catch(() => null)) list[`${PLATES}/${basename(at)}`] = job?.plate === at ? now() : { failed: failed.get(at) };
    return list;
  }

  // Waits until what moves on these pages is filmed, or can't be. Gives what is missing then.
  async function settled(dirs, signal, until = Infinity) {
    const missing = async () => Object.entries(await left()).filter(([dir]) => dirs.includes(dir)), waits = (list) => list.some(([, { failed }]) => !failed);
    let list = await missing();
    if (waits(list)) start();
    for (; waits(list) && Date.now() < until && !signal.aborted; list = await missing()) await Promise.race([over, wait(1000)]);
    return Object.fromEntries(list);
  }

  // The page asks for it once the film is open, so that opening comes first. With several pages they come one after the other.
  async function start(tried = []) {
    const found = await wanted(tried).catch(() => null);   // a film that can't be read says so elsewhere
    if (!found || job) return;
    const { file, recipe, plate } = found, fresh = join(dirname(plate), unfinished(`${basename(plate)}.filming`)), stop = new AbortController(), { signal } = stop, mine = job = { done: 0, total: Math.round(recipe.duration * (recipe.fps ?? 60)), plate, stop };
    send("filming", now());
    // A page someone brought to where it is may not get there by itself. The first picture mostly shows it.
    const astray = () => Object.assign(new Error("When the studio opened it again, it wasn’t as you left it"), { astray: true });
    let looked = !recipe.window;
    const count = setInterval(async () => {
      if (!looked && await sameElements(plate, fresh).then((same) => { looked = true; return !same; }, () => false)) stop.abort(astray());
      const done = (await readdir(fresh).catch(() => [])).filter((f) => /^f\d{5}\.png$/.test(f)).length;
      if (job === mine && done !== mine.done) { mine.done = done; send("filming", now()); }
    }, 1000);
    try {
      const turn = last.then(async () => {
        await rm(fresh, { recursive: true, force: true });
        const told = await capture({ ...recipe, url: await addressOf(recipe) }, fresh, { quiet: true, signal });
        if (told.astray) throw new Error("The page couldn’t be brought back to how it was");   // the picture that is there stays
        if (recipe.window && !await samePage(plate, fresh)) throw astray();
        await run(["engine/tools/proxies.mjs", film, fresh], { quiet: true, signal });
      });
      last = turn.catch(() => {});
      await turn;
      await keepMarks(plate, fresh);
      const old = `${fresh}.old`;   // a render reads the frames as it goes, so they wait for its end
      const swap = () => inTurn(() => { if (rendering()) return false; renameSync(plate, old); renameSync(fresh, plate); return true; });
      while (!await swap()) await wait(500);
      await rm(old, { recursive: true, force: true });
      job = null; failed.delete(plate);
      send("filming", null);
      send("plate", { pages: (await plateNow()).pages });
    } catch (e) {
      job = null;
      await rm(fresh, { recursive: true, force: true });
      if (e.astray) await writeRecipe(file, { ...recipe, duration: 1 / 60, wanted: recipe.duration }).catch(() => {});   // it would come back the same way each time: only filming it again asks for its seconds again
      send("filming", null);
      if (signal.aborted && !e.astray) return start(tried);
      failed.set(plate, e.message);
      send("filming-failed", { error: e.message, elsewhere: recipe.window === "elsewhere" });   // the recipe still asks for it, so it is tried again when the film is next opened
    } finally { clearInterval(count); ring(); ({ promise: over, resolve: ring } = Promise.withResolvers()); }
    await start([...tried, plate]);
  }
  // The pages that the scenes in a window show now. One whose scene is gone, undone or deleted, is not filmed any further.
  async function show(dirs, by) {
    windows.set(by, dirs.map((dir) => resolve(film, dir)).filter((plate) => dirname(plate) === join(film, PLATES)));
    const mine = job, there = await shown().catch(() => null);
    if (there && mine && !there.has(mine.plate)) mine.stop.abort();
    start();
  }
  const gone = (by) => windows.delete(by);
  return { now, show, gone, start: () => { start(); }, left, settled };
}

// stopped: the page says it in its own way where an agent can start it.
function notRunning(detail, agent) { const e = trouble("The site isn’t running", detail, undefined, agent); e.trouble.stopped = true; return e; }
// Whether anything is there, for a site on this computer. That is known at once, long before a browser is up to look.
export async function answers(url) {
  if (!isHere(url)) return;
  const { hostname, host, port, protocol } = new URL(url), at = { host: hostname.endsWith("localhost") ? "localhost" : hostname.replace(/^\[|\]$/g, ""), port: port || (protocol === "https:" ? 443 : 80) };
  if (!await new Promise((ok) => { const line = connect(at, () => { line.destroy(); ok(true); }).on("error", () => ok(false)); })) throw notRunning(`Start it so that it answers at ${host}, then try again.`, `Start it yourself, in the background, so that it answers at ${host}. Then try again`);
}
// The site in a folder may answer somewhere else by now, or not at all, and then another site may have its old address.
export async function addressOf({ url, folder, window }, signal = new AbortController().signal) {
  if (!folder || (window && !isHere(url))) return url;
  const site = await siteIn(folder, null, { say: () => {}, signal }).catch((e) => { throw e.trouble ? e : trouble("The site’s folder was moved or deleted", `It was ${short(folder)}. Put it back there.`); });
  if (site.ask) throw notRunning(`Run ${site.ask.command} in ${short(folder)}.`, `Run "${site.ask.command}" in ${folder} yourself, in the background. Then try again`);
  return window ? new URL(site.url).origin + url.slice(new URL(url).origin.length) : site.url;   // in the browser window someone may have gone on to another page of it
}

// A key may aim at something that was on the still picture and is not there any more once the page moves. It stays where it was.
export async function keepMarks(plate, fresh) {
  const marks = ({ events }) => events.filter((e) => e.do === "mark" && e.box), was = await readJson(join(plate, "events.json")), is = await readJson(join(fresh, "events.json"));
  const there = new Set(marks(is).map((e) => e.name)), gone = marks(was).filter((e) => !there.has(e.name));
  if (gone.length) await writeFile(join(fresh, "events.json"), JSON.stringify({ ...is, events: [...is.events.filter((e) => !gone.some((g) => g.name === e.name)), ...gone] }, null, 1));
}
