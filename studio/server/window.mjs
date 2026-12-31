// "Film this": a real browser window in which someone brings a page to where they want it, signs in, opens a menu, scrolls.
// The picture is taken from that very page, and what was done on it becomes the recipe that films it again.
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { isHere } from "../../engine/capture/open.mjs";
import { fault } from "./film.mjs";
import { didNotOpen, nameOf, PAGE, trouble } from "./make.mjs";
import { keepSession, openProfile, signedInTo } from "./profile.mjs";
import { newRecipe } from "./recipe.mjs";
import { TELL, WATCH, WORLD } from "./recorder.mjs";
import { unfinished } from "./run.mjs";
import { takeStill, within } from "./still.mjs";
import { FILMS } from "./where.mjs";

let open = null, count = 0;   // the one window
const there = () => open ?? (() => { throw fault(409, "There is no browser window open. Open the page in it first."); })();
export const toFront = () => there().front();
export const press = () => there().press();   // the studio's own "Film this"

// The same window for a sign-in and nothing else. There is no button and no pen in it, and nobody is told what happens there.
// It is over when the person closes the window; whoever asks for the same page meanwhile waits for that as well.
export async function signInAt(address, where) {
  if (open?.address === address) { await open.front(); return open.over; }
  if (open) { await open.front(); throw trouble("The browser window is open already", "It is in front now. Close it, then try again.", undefined, "It is in front now, with another page. Ask the person to close it, then try again"); }
  const { promise: over, resolve, reject } = Promise.withResolvers(), mine = open = { address, over, front: async () => { await context?.pages().at(-1)?.bringToFront().catch(() => {}); }, press: () => {} };
  let context = null, keeping = 0, busy = false;
  over.catch(() => {});
  try {
    context = await openProfile([`--window-size=${PAGE.width},${PAGE.height + 87}`]).catch((e) => { throw cantOpen(e); });
    const closed = new Promise((ok) => { context.on("close", ok); }), page = context.pages()[0] ?? await context.newPage();
    const watch = (page) => page.on("close", () => { if (!context.pages().length) context.close().catch(() => {}); });   // without its last window the browser itself would stay
    context.on("dialog", () => {}); context.on("page", watch); watch(page);   // the person answers what a page asks
    const opening = goThere(page, address, where);
    await Promise.race([opening, closed, new Promise((ok) => setTimeout(ok, 5000))]);
    opening.catch(() => {});
    await mine.front();
    // The window may be closed at any moment, and with it goes what a browser forgets.
    keeping = setInterval(async () => {
      if (busy) return;
      busy = true;
      for (const p of context.pages()) await keep(context, { page: p, run: (f) => p.evaluate(f) }).catch(() => {});
      busy = false;
    }, 1000);
    await closed;
    await signedInTo(address);
    resolve();
  } catch (e) { reject(e); } finally {
    clearInterval(keeping);
    await context?.close().catch(() => {});
    if (open === mine) open = null;
  }
  return over;
}
// Mostly it is known at once when a page can't be opened. A slow one is the person's to wait for; and what the browser
// asks about by itself, a password for the site or a certificate made on this computer, takes them longer.
const goThere = (page, address, where) => page.goto(address, { waitUntil: "commit", timeout: 0 }).catch((e) => { if (!/ERR_ABORTED|interrupted by another navigation|ERR_HTTP_RESPONSE_CODE_FAILURE|ERR_INVALID_AUTH|has been closed/.test(e.message) && !(/ERR_CERT/.test(e.message) && isHere(address))) throw didNotOpen(e, where); });

// Opens the page and waits for the press. Gives what look() gives, and with it the plate, which is taken already, its
// scale and the steps of its recipe; or null when the window was closed. The window closes with the answer.
export async function fromWindow(address, { where, signal, tell, say, seen }) {
  signal.throwIfAborted();
  if (open) { await open.front(); throw trouble("The browser window is open already", "It is in front now. Click Film this in it, or close it to open another page."); }
  const tabs = [];   // the one used last comes last
  let context = null, waiting = null, shown = 1, watching = 0, gone;
  const closed = new Promise((ok) => { gone = () => ok(null); }), close = () => context?.close().catch(() => {}), isClosed = () => Promise.race([closed.then(() => true), new Promise((ok) => setTimeout(ok, 300))]);
  const mine = open = {
    front: async () => { await tabs.at(-1)?.page.bringToFront().catch(() => {}); },
    press: () => { const tab = tabs.at(-1); if (waiting && tab) waiting(tab); },
  };
  signal.addEventListener("abort", close);
  try {
    say(`Opening ${where}`);
    context = await openProfile([`--window-size=${PAGE.width},${PAGE.height + 87}`]).catch((e) => { throw cantOpen(e); });
    context.on("close", gone);
    context.on("dialog", () => {});   // the person answers it
    signal.throwIfAborted();

    // The page has the size of the picture from the start. When it doesn't fit on the screen it is shown smaller, as a
    // whole; the page itself knows nothing of that.
    const first = context.pages()[0] ?? await context.newPage(), cdp = await context.newCDPSession(first), { windowId } = await cdp.send("Browser.getWindowForTarget");
    const { width, height, bar } = await first.evaluate(() => ({ width: screen.availWidth, height: screen.availHeight, bar: outerHeight - innerHeight }));
    const fit = (w, h) => Math.round(Math.min(1, w / PAGE.width, (h - bar) / PAGE.height) * 1000) / 1000;
    shown = fit(width, height);
    await cdp.send("Browser.setWindowBounds", { windowId, bounds: { width: Math.ceil(PAGE.width * shown), height: Math.ceil(PAGE.height * shown) + bar } });
    watching = setInterval(async () => {
      const now = await tabs.at(-1)?.cdp.send("Browser.getWindowForTarget").catch(() => null);
      if (!now || waiting === null || fit(now.bounds.width, now.bounds.height) === shown) return;
      shown = fit(now.bounds.width, now.bounds.height);
      for (const t of tabs) t.metrics().catch(() => {});
    }, 1000);

    context.on("page", (page) => watchTab(page, windowId).catch(() => {}));   // it was closed again at once
    await watchTab(first, windowId);
    const opening = goThere(first, address, where);
    await Promise.race([opening, new Promise((ok) => setTimeout(ok, 5000))]);
    opening.catch(() => {});   // later on, the browser says it itself
    signal.throwIfAborted();
    await mine.front();
    tell({ window: { shown } });
    say("Go to what you want to film, then click Film this");

    for (;;) {
      const tab = await Promise.race([new Promise((ok) => { waiting = ok; }), closed]), folder = join(FILMS, `${unfinished(".new")}-still-${++count}`);
      waiting = null;
      if (!tab) return null;
      say("Taking its picture");
      try {
        if (!/^(https?|file):/.test(tab.page.url())) throw trouble("There is no page in this tab", "Open one, or go to another tab, then click Film this again.");
        const { title, site, picture, ...still } = await takeStill(tab, folder, { url: () => tab.recipe.read().url, seen, signal });
        await keep(context, tab).catch(() => {});
        const { url, setup, signIn } = tab.recipe.read();
        return { url, name: nameOf({ url, title, site }), ...still, picture, plate: folder, setup, signIn: signIn || tab.signedIn, now: new Date().toISOString(), window: true };
      } catch (e) {
        await rm(folder, { recursive: true, force: true });
        signal.throwIfAborted();
        if (await isClosed()) return null;
        say(e.trouble ? `${e.trouble.title}. ${e.trouble.detail}` : "Couldn’t take the picture. Click Film this to try again");   // the window stays, with everything in it
        tab.run(() => secondUnit.work(false), null, Infinity).catch(() => {});   // as soon as the page answers; a new press doesn't wait for it
      }
    }
  } catch (e) {
    signal.throwIfAborted();
    if (context && await isClosed()) return null;
    throw e;
  } finally {
    clearInterval(watching);
    signal.removeEventListener("abort", close);
    await close();
    if (open === mine) open = null;
  }

  async function watchTab(page, windowId) {
    const cdp = await context.newCDPSession(page), at = await cdp.send("Browser.getWindowForTarget"), opener = await page.opener();
    page.on("close", () => { const i = tabs.findIndex((t) => t.page === page); if (i >= 0) tabs.splice(i, 1); if (!context.pages().length) close(); });   // without its last window the browser itself would stay
    // A small window that a page opens, mostly for a sign-in with someone else, is left alone.
    if (opener && at.windowId !== windowId) { tabs.find((t) => t.page === opener)?.recipe.add({ do: "left-out", why: "frame" }); return; }
    const { frameTree: { frame } } = await cdp.send("Page.getFrameTree");
    const run = async (f, arg, ms) => {
      const { executionContextId: contextId } = await within(cdp.send("Page.createIsolatedWorld", { frameId: frame.id, worldName: WORLD }), ms);
      const { result, exceptionDetails } = await within(cdp.send("Runtime.evaluate", { expression: typeof f === "string" ? f : `(${f})(${JSON.stringify(arg) ?? ""})`, contextId, awaitPromise: true, returnByValue: true }), ms);
      if (exceptionDetails) throw new Error("the page could not be read");   // what it says may hold parts of the page
      return result.value;
    };
    // 0: as many pixels as the screen has.
    const tab = { page, cdp, run, recipe: newRecipe(frame.url + (frame.urlFragment ?? "")), signedIn: false, shown: () => shown, metrics: (deviceScaleFactor = 0) => within(cdp.send("Emulation.setDeviceMetricsOverride", { ...PAGE, deviceScaleFactor, mobile: false, scale: shown })) };
    cdp.on("Runtime.bindingCalled", ({ name, payload }) => { if (name === TELL && payload.length < 20000) hear(tab, JSON.parse(payload)); });
    cdp.on("Page.frameNavigated", ({ frame: f }) => { if (!f.parentId) { tab.signedIn ||= tab.recipe.read().signIn; tab.recipe = newRecipe(f.url + (f.urlFragment ?? ""), tab.recipe); } });
    cdp.on("Page.navigatedWithinDocument", ({ frameId, url }) => { if (frameId === frame.id) tab.recipe.moved(url); });
    page.on("load", () => keep(context, tab).catch(() => {}));
    tabs.push(tab);
    await Promise.all([
      cdp.send("Page.enable"), cdp.send("Runtime.enable"), tab.metrics(), cdp.send("Emulation.setScrollbarsHidden", { hidden: true }),   // as in the picture
      cdp.send("Runtime.addBinding", { name: TELL, executionContextName: WORLD }),
      cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: WATCH, worldName: WORLD, runImmediately: true }),
    ]);
  }

  function hear(tab, said) {
    if (tabs.at(-1) !== tab && tabs.includes(tab)) tabs.push(...tabs.splice(tabs.indexOf(tab), 1));
    if (said.press) waiting?.(tab);
    else if (!said.here) tab.recipe.add(said);
  }
}

// So that whoever films the page again is still signed in.
const keep = async (context, { run }) => { const { origin, storage } = await run(() => ({ origin: location.origin, storage: location.origin === "null" ? null : Object.entries(sessionStorage) })); if (storage) await keepSession(context, origin, storage); };   // both at once: the page can move on to another site at any moment

function cantOpen(e) {
  if (e.trouble) return e;
  if (/already in use|ProcessSingleton|existing browser session/.test(e.message)) return trouble("The browser window is open in another studio", "Two studios can’t share its sign-ins at the same time. Close that window first.");
  if (/not found|Executable doesn.t exist/.test(e.message)) return trouble("Google Chrome isn’t on this computer", "The studio records pages with it. Install it, then try again.");
  return trouble("The browser window didn’t open", "Try again. If it still doesn’t, restart the studio.");
}
