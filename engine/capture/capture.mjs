// Film a real page as a "plate": a PNG per frame, on a paused clock, every CSS animation, transition and
// <video> stepped by hand, so the product's own motion lands frame-exact. The real mouse glides to each target on
// the same path the film's drawn pointer takes, so hover states arrive and leave with it.
//
//   node engine/capture/capture.mjs page.capture.json     paths in it are relative to where it lies
//   … --elements    only reads the page's elements again; the frames stay as they are
//   … --profile <folder>    as the person whose browser profile it is (the studio hands over a copy)
//   … --rehearse <script>   runs through it in a moment and takes only the first frame. It stops at the first step that
//                                            doesn't work. A target may then also be a name, such as the words on a thing, if it means one thing
//                                            only. report.json then also has "failed" ({ is, why, … } of that step, `is` being what the step says it
//                                            is, and "among", the things it may have meant), "targets" (what each step's target came to), "clicks"
//                                            (what each really hit, where, and what changed after it), "things" (what can be named in the first
//                                            frame, each with a target that fits it alone), "later" (the same at the end), "moves", "away" (the page
//                                            asks who you are), "status", and what page it is at the end, of which look.jpg is a picture. <script>
//                                            knows the parts of a page and runs in a world of its own beside the page's (studio/server/seeing.mjs)
//
// shot.json:
// {
//   "url": "http://localhost:3000/orders",
//   "out": "../public/plates/01-new-order",   // must end in public/plates/<name>; only its frames are replaced
//   "viewport": { "width": 1440, "height": 900 },
//   "scale": 2,                              // device pixel ratio: 2 for wide shots, 3 when the camera pushes past 2×
//   "fps": 60, "duration": 6,                // seconds recorded
//   "lead": 0.55,                            // seconds the pointer takes to glide to each target (the film's Cursor reads it)
//   "clip": "main" | { "x": 0, "y": 0, "width": 1440, "height": 900 },   // optional, CSS px or a selector; kept inside the viewport
//   "now": "2026-01-01T10:00:00",           // the page's clock (dates in the UI read from it)
//   "storage": { "key": "json string" },    // localStorage set before the page loads
//   "css": "…",                              // extra CSS, e.g. hide controls that are only for development, or isolate one component
//   "card": true,                            // a page written for the film, such as a title: its time begins with the scene
//   "patient": true,                         // the film's clock stands still while something the page has asked for is on its way
//   "vars": { "--accent": "#ff5a1f" },       // CSS custom properties of the page's root, over the page's own
//   "replace": [["from", "to"]],             // rewrite the page HTML as it loads (sample names); the page's own files are untouched
//   "isolate": { "out": "../public/plates/01-naked", "targets": ["#menu", ".toast"] },
//                                            // also write a second plate of the same frames with only these components
//                                            // showing, on a transparent background (see "Isolated plates" below)
//                                            // "storage", "replace" and "isolate" only count here: the studio leaves them out
//   "setup": [ steps ],                      // run before frame 0, not recorded (rebuild state from an earlier shot here)
//   "steps": [                               // run while recording; "at" is seconds from frame 0
//     { "at": 0.4, "do": "hover", "target": "role=button[name='New order']" },
//     { "at": 0.9, "do": "click", "target": "role=button[name='New order']", "hold": 0.12 },
//     { "at": 1.8, "do": "type",  "target": "role=textbox[name='Table']", "text": "Window", "cps": 22 },
//     { "at": 3.0, "do": "press", "key": "Enter" },
//     { "at": 3.5, "do": "scroll", "target": "#list", "by": 400, "dur": 0.8 },
//                                                        // in "setup" also { "do": "scroll", "to": { "x": 0, "y": 400 } }: to that place at once
//     { "at": 3.8, "do": "set", "target": "#size", "value": "Large" },   // pick in a list, or set a slider or a date
//     { "at": 4.0, "do": "wait", "ms": 8000 },          // advance the page clock without recording (a simulated delay)
//     { "at": 4.2, "do": "move", "x": 900, "y": 500 },  // glide the pointer to a point (CSS px)
//     { "at": 5.0, "do": "drag", "target": "…", "to": { "x": 900, "y": 500 }, "dur": 0.8 },  // press on it, drag to a point, release
//     { "at": 4.4, "do": "leave" },                     // glide the pointer out of the bottom of the frame
//     { "at": 4.8, "do": "mark", "name": "result", "target": "role=dialog" }   // a named moment (+ the target's box)
//   ]
// }
// Targets are Playwright selectors (css, text=…, role=…[name='…']). `[name='…']` is an exact, case-sensitive match on
// the whole accessible name; use `[name=/…/]` for part of one, and scope with `role=dialog[name='…'] >> …` when a name
// repeats. Pointer steps use page.mouse at the target's centre, so real :hover and :active states render. A target
// that isn't found, or whose centre is off screen, is reported and its step skipped. "clear": true empties a
// field before typing. A setup step that says "left-out" stands where something was done that a recipe may not hold.
//
// Isolated plates: every frame is shot twice, as the page is, then with everything but the targets hidden
// (visibility, so nothing moves) and the background left transparent; the isolation is on only for that one
// screenshot, so the page is driven, hovered and clicked exactly as in the window plate and the two plates match
// frame for frame (a film can dissolve between them, or put a component alone on any field). Inside a target the
// page's own rules still apply (a hidden child stays hidden). Both plates get the same events.json.
//
// The text caret is hidden in plates (Chrome blinks it on wall time, so it would flicker); draw one in the film if needed.
//
// Writes <out>/f00000.png …, <out>/events.json (each step's time, its target's box and the pointer, in plate pixels;
// the lead; each click's hold), <out>/elements.json (every element that can be seen in frame 0, see elements.mjs),
// <out>/report.json (errors and warnings, frame count, clip).
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, unlinkSync } from "node:fs";
import { dirname, resolve, basename } from "node:path";
import { writeElements, writtenIn } from "./elements.mjs";
import { GONE, isHere, loaded, openPage, picture, sentAway, within } from "./open.mjs";

const shotPath = resolve(process.argv[2] || "");
if (!process.argv[2] || !existsSync(shotPath)) {
  console.error("usage: node capture.mjs shot.json");
  process.exit(2);
}
const shot = JSON.parse(readFileSync(shotPath, "utf8"));
const candidates = [resolve(process.cwd(), "package.json"), process.env.PLAYWRIGHT_FROM].filter(Boolean);
let chromium;
for (const c of candidates) {
  try { ({ chromium } = createRequire(c)("playwright-core")); break; } catch { /* try the next */ }
}
if (!chromium) { console.error("playwright-core not found; npm i -D playwright-core, or set PLAYWRIGHT_FROM"); process.exit(2); }

const FPS = shot.fps ?? 60;
const SCALE = shot.scale ?? 2;
const LEAD = shot.lead ?? 0.55;
const TOTAL = Math.round((shot.duration ?? 4) * FPS);
const given = (flag) => (process.argv.includes(flag) ? resolve(process.argv[process.argv.indexOf(flag) + 1]) : null);
const ONLY = process.argv.includes("--elements"), PROFILE = given("--profile"), REHEARSE = given("--rehearse");
const VIEW = shot.viewport ?? { width: 1440, height: 900 };
const out = resolve(dirname(shotPath), shot.out ?? "../public/plates/plate");
// Guard: only ever write into public/plates/<name>, and only replace this script's own files there.
if (basename(dirname(out)) !== "plates" || basename(dirname(dirname(out))) !== "public") {
  console.error(`"out" must be …/public/plates/<name>; got ${out}`);
  process.exit(2);
}
const iso = shot.isolate?.targets?.length ? { out: resolve(dirname(shotPath), shot.isolate.out ?? `${shot.out}-naked`), targets: shot.isolate.targets } : null;
if (iso && (basename(dirname(iso.out)) !== "plates" || basename(dirname(dirname(iso.out))) !== "public" || iso.out === out)) {
  console.error(`"isolate.out" must be another …/public/plates/<name>; got ${iso.out}`);
  process.exit(2);
}
if (!ONLY) for (const dir of [out, iso?.out].filter(Boolean)) {
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (/^f\d{5}\.png$/.test(f) || f === "events.json" || f === "elements.json" || f === "report.json") unlinkSync(resolve(dir, f));
}
// Scoped under a class that is set only for the isolated screenshot. The targets' ancestors are hidden too (their
// own boxes and backgrounds), so a target needs `visibility: visible` itself; its children keep their own rules.
const T = iso ? iso.targets.join(", ") : "";
const isoCss = iso ? `html.__iso, html.__iso body { background: transparent !important; } ` +
  `html.__iso body *:not(:is(${T}), :is(${T}) *) { visibility: hidden !important; } ` +
  `html.__iso :is(${T}) { visibility: visible !important; }` : "";

const LOOK = { viewport: VIEW, deviceScaleFactor: SCALE, reducedMotion: "no-preference", ignoreHTTPSErrors: isHere(shot.url) };
const own = (channel) => chromium.launchPersistentContext(PROFILE, { ...LOOK, channel, chromiumSandbox: true });
const browser = PROFILE ? await own("chrome").catch((e) => { if (/not found/.test(e.message)) return own("chromium"); throw e; }) : await chromium.launch({ channel: "chrome", chromiumSandbox: true });
const context = PROFILE ? browser : await browser.newContext(LOOK);
if (PROFILE) {   // what a browser forgets when it closes
  const { cookies = [], storage = {} } = (() => { try { return JSON.parse(readFileSync(`${PROFILE}/second-unit.json`, "utf8")); } catch { return {}; } })(), { origin } = new URL(shot.url);
  if (cookies.length) await context.addCookies(cookies);
  if (storage[origin]) await context.addInitScript(({ origin, kept }) => { try { if (location.origin === origin && !sessionStorage.getItem("__kept")) { for (const [k, v] of kept) sessionStorage.setItem(k, v); sessionStorage.setItem("__kept", "1"); } } catch { /* a frame without storage */ } }, { origin, kept: storage[origin] });
}
const errors = [], warnings = [], failed = [], clicks = [];   // the last two for a rehearsal
// Before any page script, on every document (a navigation keeps them): the storage seed, the stepping hooks, the
// <video> takeover (play(), autoplay and playbackRate all follow the film's clock), the capture CSS and the page's "vars".
await context.addInitScript(({ storage, css, vars }) => {
  // seed once per capture (a later navigation in the shot keeps the app's own changes)
  try { if (!sessionStorage.getItem("__seeded")) { for (const [k, v] of Object.entries(storage || {})) localStorage.setItem(k, v); sessionStorage.setItem("__seeded", "1"); } } catch { /* opaque origin */ }
  const P = HTMLMediaElement.prototype;
  const nativePaused = Object.getOwnPropertyDescriptor(P, "paused").get;
  const nativePause = P.pause;
  const want = (v, on) => { if (v.__wants !== on) { v.__wants = on; v.dispatchEvent(new Event(on ? "play" : "pause")); if (on) v.dispatchEvent(new Event("playing")); } };
  P.play = function () { nativePause.call(this); want(this, true); return Promise.resolve(); };
  P.pause = function () { nativePause.call(this); want(this, false); };
  Object.defineProperty(P, "paused", { get() { return this.__wants === undefined ? nativePaused.call(this) : !this.__wants; }, configurable: true });
  // autoplay starts playback without play(): take it over the moment it starts
  document.addEventListener("play", (e) => { const v = e.target; if (v instanceof HTMLMediaElement && v.__wants === undefined) { nativePause.call(v); v.__wants = true; } }, true);
  // The browser's clock for animations stands still (hold, below). A page may set when one starts by performance.now(),
  // which in a browser is the same clock, so to the page it is here as well.
  const T = DocumentTimeline.prototype, timeOf = Object.getOwnPropertyDescriptor(AnimationTimeline.prototype, "currentTime").get, ahead = () => performance.now() - timeOf.call(document.timeline);
  Object.defineProperty(T, "currentTime", { get() { return timeOf.call(this) === null ? null : performance.now(); }, configurable: true });
  const start = Object.getOwnPropertyDescriptor(Animation.prototype, "startTime"), shifted = (a, v, by) => (typeof v === "number" && a.timeline instanceof DocumentTimeline ? v + by : v);
  Object.defineProperty(Animation.prototype, "startTime", { ...start, get() { return shifted(this, start.get.call(this), ahead()); }, set(v) { start.set.call(this, shifted(this, v, -ahead())); } });
  // A player with music follows the clock of its sound. That one would run on while a picture is taken, so to the page it is
  // the page's clock as well. It stands still for as long as the sound is suspended.
  const sounds = new WeakMap(), nativeTime = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, "currentTime").get;
  const heard = (ctx) => {
    const now = performance.now(); let c = sounds.get(ctx);
    if (!c) { sounds.set(ctx, c = { time: nativeTime.call(ctx), seen: now, runs: ctx.state === "running" }); ctx.addEventListener("statechange", () => { heard(ctx); c.runs = ctx.state === "running"; }); }
    if (c.runs) c.time += (now - c.seen) / 1000;
    c.seen = now;
    return c.time;
  };
  Object.defineProperty(AudioContext.prototype, "currentTime", { get() { return heard(this); }, configurable: true });
  AudioContext.prototype.getOutputTimestamp = function () { return { contextTime: heard(this), performanceTime: performance.now() }; };
  // Everything that moves by a clock goes on by dt, as the page has it by then: paused, backwards, at a speed of its own.
  const roots = (from) => [from, ...[...from.querySelectorAll("*")].filter((e) => e.shadowRoot).flatMap((e) => roots(e.shadowRoot))], known = new WeakSet(), hidden = new Set();   // hidden: no list of the page has them
  window.__hidden = (a) => hidden.add(a);
  let all = [document];
  const each = (what) => all.flatMap((root) => [...root.querySelectorAll(what)]);
  window.__step = (dt) => {
    wear();
    all = roots(document);
    const onward = (a) => {
      if (a.playState !== "running" || !(a.timeline instanceof DocumentTimeline)) return;   // one that follows the scrolling does so by itself
      const to = a.currentTime + dt * a.playbackRate;
      a.currentTime = a.playbackRate < 0 ? Math.max(to, 0) : Math.min(to, a.effect?.getComputedTiming().endTime ?? 0);   // at its end it is over, and says so to the page
    };
    for (const a of all.flatMap((root) => root.getAnimations())) { hidden.delete(a); if (known.has(a)) onward(a); else known.add(a); }   // its start is seen first
    for (const a of hidden) { onward(a); if (/idle|finished/.test(a.playState)) hidden.delete(a); }
    for (const s of new Set(each("animate, animateMotion, animateTransform, set").map((e) => { let s = e.ownerSVGElement; while (s?.ownerSVGElement) s = s.ownerSVGElement; return s; }))) if (s && !s.animationsPaused()) s.setCurrentTime(s.getCurrentTime() + dt / 1000);
    for (const v of each("video")) {
      if (!v.__wants) continue;
      const d = v.duration || Infinity;
      let t = v.currentTime + (dt / 1000) * (v.playbackRate || 1);
      if (t >= d) { if (v.loop) t %= d; else { t = d; v.__wants = false; v.dispatchEvent(new Event("pause")); v.dispatchEvent(new Event("ended")); } }
      v.currentTime = t;
      v.dispatchEvent(new Event("timeupdate"));
    }
  };
  // Resolves once no stepped video is still seeking (no page timers: they're frozen with the clock).
  window.__seeked = () => Promise.all(each("video").filter((v) => v.seeking)
    .map((v) => new Promise((ok) => v.addEventListener("seeked", ok, { once: true }))));
  // Sheets beside the page's own, as not every page allows a <style>. The values are set through
  // the rule itself, so that none can ever be read as more CSS. Before the page's own scripts, which may read them, and once
  // more after those, because some put a list of their own in the place of this one.
  const own = [new CSSStyleSheet()];
  own[0].replaceSync("*,html{scroll-behavior:auto!important} " + css);
  if (vars) { const sheet = new CSSStyleSheet(), rule = sheet.cssRules[sheet.insertRule(":root {}")]; for (const [name, value] of Object.entries(vars)) rule.style.setProperty(name, value, "important"); own.push(sheet); }
  const wear = () => { const there = [...document.adoptedStyleSheets], missing = own.filter((sheet) => !there.includes(sheet)); if (missing.length) document.adoptedStyleSheets = [...there, ...missing]; };
  wear(); document.addEventListener("DOMContentLoaded", wear); window.addEventListener("load", wear);
}, { storage: shot.storage, css: (shot.css || "") + " " + isoCss, vars: shot.vars });
// "replace": [[from, to], ...] rewrites the page's HTML as it loads (sample names and data) without touching the
// page's own files. Applied to the document request only.
if (Array.isArray(shot.replace) && shot.replace.length) {
  const docUrl = new URL(shot.url); docUrl.hash = "";
  await context.route((u) => u.href.split("#")[0] === docUrl.href, async (route) => {
    const res = await route.fetch();
    let body = await res.text();
    const missed = [];
    for (const [from, to] of shot.replace) { if (!body.includes(from)) missed.push(from); body = body.split(from).join(to); }
    if (missed.length) console.error("replace: not found in the page:", missed.map((m) => m.slice(0, 60)));
    await route.fulfill({ response: res, body, headers: { ...res.headers(), "content-type": "text/html; charset=utf-8" } });
  });
}
const page = context.pages()[0] ?? await context.newPage();
page.setDefaultTimeout(120000);   // a busy computer can take long over one large picture
const real = (ms) => new Promise((ok) => setTimeout(ok, ms)), onItsWay = new Map(), LONG = 5000, PAGE = 30000;   // what the page has asked for, and until when it is waited for; ms that is, and for another page
let came = 0;
if (shot.patient) {
  page.on("request", (r) => { if (!["eventsource", "media", "ping"].includes(r.resourceType())) onItsWay.set(r, Date.now() + (r.isNavigationRequest() && r.frame() === page.mainFrame() ? PAGE : LONG)); });
  for (const over of ["requestfinished", "requestfailed"]) page.on(over, (r) => { came++; onItsWay.delete(r); });
}
let status = 0;
if (REHEARSE) page.on("response", (r) => { if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) status = r.status(); });
if (!PROFILE) {   // what the page of someone who is signed in writes there is theirs
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
}

await page.clock.install({ time: new Date(shot.now ?? "2026-01-01T10:00:00") });
// The clock that a page's animations follow is the browser's, and stands still, so that they only go on with __step. The
// parts that the browser makes itself, such as the hint in an empty field, and closed shadow roots keep theirs out of every
// list, so it is told of each that starts. A frame from another site may have a process, and with it a clock, of its own.
let holding = Promise.resolve();
const besides = (f) => { holding = holding.then(f).catch(() => {}); };   // one after the other: the browser forgets the last one it named
async function hold(what) {
  const cdp = await context.newCDPSession(what);
  cdp.on("Animation.animationStarted", ({ animation: { id } }) => besides(async () => {
    const { remoteObject: { objectId } } = await cdp.send("Animation.resolveAnimation", { animationId: id });
    await cdp.send("Runtime.callFunctionOn", { objectId, functionDeclaration: "function () { window.__hidden?.(this); }" });
  }));
  await cdp.send("Animation.enable");
  await cdp.send("Animation.setPlaybackRate", { playbackRate: 0 });
}
await hold(page);
page.on("framenavigated", (f) => { if (f.parentFrame()) besides(() => hold(f)); });
// A drawing can be made in a worker, which has a clock of its own. From the first picture it asks for, that one stands still
// as well, and goes on with the page's. A worker that draws nothing keeps its clock.
page.on("worker", (w) => w.evaluate(() => {
  const draw = self.requestAnimationFrame?.bind(self), running = performance.now.bind(performance);
  if (!draw) return;
  let held = null, last = 0, asked = new Map();
  performance.now = () => held ?? running();
  self.requestAnimationFrame = (f) => { held ??= running(); asked.set(++last, f); return last; };
  self.cancelAnimationFrame = (n) => { asked.delete(n); };
  self.__step = (dt) => held !== null && new Promise((ok) => draw(() => {
    const now = asked; asked = new Map(); held += dt;
    for (const f of now.values()) try { f(held); } catch (e) { reportError(e); }
    draw(() => ok());   // by then the picture is on the page
  }));
}).catch(() => {}));
const inWorkers = async (ms) => { for (let left = ms; left > 0 && page.workers().length; left -= 50) await Promise.all(page.workers().map((w) => within(w.evaluate((dt) => self.__step?.(dt), Math.min(50, left)).catch(() => {}), 1000))); };
// A world of its own beside the page's, where the script that knows its parts runs.
let eyes = null;
if (REHEARSE) {
  const cdp = await context.newCDPSession(page), worldName = "second-unit";
  await cdp.send("Page.enable");
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: readFileSync(REHEARSE, "utf8"), worldName });
  const { frameTree: { frame: { id: frameId } } } = await cdp.send("Page.getFrameTree");
  eyes = async (f, arg = null) => {
    const { executionContextId: contextId } = await cdp.send("Page.createIsolatedWorld", { frameId, worldName });
    const { result, exceptionDetails } = await cdp.send("Runtime.evaluate", { expression: `(${f})(${JSON.stringify(arg)})`, contextId, returnByValue: true });
    if (exceptionDetails) throw new Error("the page could not be read");   // what it says may hold parts of the page
    return result.value;
  };
}
await openPage(page, shot.url, ...(REHEARSE ? [15000, 15000] : [30000, 90000])).catch(async (e) => {   // long, for a busy computer: whatever is missing by then stays out of the pictures
  if (REHEARSE && e.message.includes("ERR_HTTP_RESPONSE_CODE_FAILURE")) return page.waitForURL(/^chrome-error:/, { timeout: 5000 });   // an error without a page: its number says enough
  if (!ONLY) throw e;
  console.error(`The page at ${shot.url} doesn’t answer. Nothing was changed.`);
  await browser.close();
  process.exit(1);
});
// A page can run without an end, and then answers nothing any more.
const STUCK = REHEARSE ? 60000 : 120000;
let alive = Date.now();   // when it last did what it was told
setInterval(() => { if (Date.now() - alive > STUCK) { console.error("capture.mjs: stuck"); process.exit(1); } }, 1000).unref();
// A page may go on to another address by itself at any moment. Then the film goes on there.
const went = async (e) => { if (!GONE.test(e.message)) throw e; await loaded(page, 30000, 30000); };
// Freeze the fake clock: otherwise it runs on in real time between steps and every screenshot lets the page run on.
const freeze = async () => page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);   // far enough ahead for a busy computer
await freeze().catch((e) => went(e).then(freeze));

const deaf = new WeakSet();   // frames that don't answer
const inFrames = (f, arg) => Promise.all(page.frames().filter((frame) => frame.parentFrame() && !deaf.has(frame)).map((frame) => within(frame.evaluate(f, arg).catch(() => {}), 1000, () => { deaf.add(frame); })));
const onward = (dt) => window.__step?.(dt), seeked = () => window.__seeked?.();

const tick = async (ms) => {
  if (shot.patient && ms > 100) { for (let gone = 0; gone < ms; gone += 100) await tick(Math.min(100, ms - gone)); return; }
  try {
    await page.clock.runFor(ms);
    await within(holding, 1000);
    await Promise.all([page.evaluate(onward, ms), inFrames(onward, ms)]);
    await inWorkers(ms);
    await within(Promise.all([page.evaluate(seeked), inFrames(seeked)]), 1000);
  } catch (e) { await went(e); }
  alive = Date.now();
  if (onItsWay.size) await arrived();
};
async function arrived() {   // one answer often leads to the next question
  const more = () => [...onItsWay.values()].some((until) => Date.now() < until);
  while (more()) { while (more()) { alive = Date.now(); await real(20); } await real(30); }
}
const box = async (target) => {
  if (!target) return null;
  const loc = page.locator(target).first();
  if (!(await loc.count().catch(() => 0))) return null;   // waiting can't help: the page clock is frozen
  return loc.boundingBox({ timeout: 5000 }).catch(() => null);   // it is there: only a busy computer takes long to say where
};
// Where the pointer goes on a target: its centre, or `aim` (fractions of its box) so the hand doesn't cover a label.
const centre = (b, aim) => ({ x: b.x + (aim?.x ?? 0.5) * b.width, y: b.y + (aim?.y ?? 0.5) * b.height });
const inView = (p) => p.x >= 0 && p.y >= 0 && p.x < VIEW.width && p.y < VIEW.height;
// For a rehearsal: a place on a target where a press really reaches it, as fractions of its box. Its middle, or the middle
// of one of its lines, or where nothing lies over it. "off": it is out of view; null: something lies all over it.
const reach = (target) => page.locator(target).first().evaluate((el) => {
  const b = el.getBoundingClientRect(), { innerWidth: w, innerHeight: h } = el.ownerDocument.defaultView, spots = [b, ...el.getClientRects()].map((r) => [r.x + r.width / 2, r.y + r.height / 2]);
  for (const y of [0.5, 0.25, 0.75]) for (const x of [0.5, 0.2, 0.8]) spots.push([b.x + b.width * x, b.y + b.height * y]);
  const seen = spots.filter(([x, y]) => x >= 0 && y >= 0 && x < w && y < h);
  const at = ([x, y]) => { let e = el.ownerDocument.elementFromPoint(x, y); for (let n; (n = e?.shadowRoot?.elementFromPoint(x, y)) && n !== e;) e = n; return e; };
  const own = (n) => { if (n?.closest("label")?.control === el) return true; for (; n; n = n.assignedSlot ?? n.parentElement ?? n.getRootNode().host) if (n === el) return true; return false; };
  const spot = seen.find((p) => own(at(p))) ?? (seen.length && at(seen[0])?.contains(el) ? seen[0] : null);
  return spot ? { x: (spot[0] - b.x) / b.width, y: (spot[1] - b.y) / b.height } : seen.length ? null : "off";
});
const hits = (target, p) => page.locator(target).first().evaluate((el, [x, y]) => { const at = document.elementFromPoint(x, y); return !!at && (el === at || el.contains(at) || at.contains(el)); }, [p.x, p.y]).catch(() => false);
const ease = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);   // = the film's easeInOut shape

let mouse = { x: VIEW.width / 2, y: VIEW.height + 40 };   // starts below the frame, where the drawn pointer enters from
await page.mouse.move(mouse.x, mouse.y);
let held = null;   // a pressed mouse button waiting for release: { at }
// after a release, nudge the mouse 1 px and back, so Chrome re-hovers a row the click rebuilt before the next screenshot
const release = async () => { if (held) { await page.mouse.up(); held = null; await page.mouse.move(mouse.x + 1, mouse.y); await page.mouse.move(mouse.x, mouse.y); } };
const pending = [];   // timed parts of steps: typing, scrolling
const ask = async (what, about) => eyes(([what, components, about]) => secondUnit[what](components, about), [what, await page.evaluate(writtenIn).catch(() => []), about]);
// For a rehearsal: those of these things that a target really fits alone, with that target.
async function sure(list) {
  const known = [];
  for (const { place, ...e } of list) for (const target of [e.target, place]) {
    const all = await page.locator(target).evaluateAll((all) => all.map((x) => { const { x: left, y: top } = x.getBoundingClientRect(); return [left, top]; })).catch(() => []);
    if (all.length !== 1 || Math.hypot(all[0][0] - e.box.x, all[0][1] - e.box.y) > 2) continue;
    known.push({ ...e, target });
    break;
  }
  return known;
}
// For a rehearsal: what a step may mean, and what it may have meant if that is nothing.
const SELECTOR = /^(role|text|css)=/;
async function meant(target) {
  if (!SELECTOR.test(target)) return sure(await ask("find", target));
  const all = await page.locator(target).evaluateAll((all) => all.map((e) => { const { x, y, width: w, height: h } = e.getBoundingClientRect(); return { x, y, w, h }; })).catch(() => []), seen = all.filter((b) => b.w && b.h);
  return all.length === 1 && seen.length ? [{ target }] : seen.length ? sure(await ask("at", seen)) : [];
}
const close = async (target) => sure(await ask("near", /"((\\.|[^"\\])*)"/.exec(target)?.[1] ?? target));
// How the page is before a click, and what is different after it: new words and words that are gone, else whether its parts
// stand differently, else whether only the picture does.
const state = async () => ({ ...await ask("state"), shot: await glance() });
async function after({ was, ...click }) {
  const is = await state(), fresh = is.words.filter((w) => !was.words.includes(w)), gone = was.words.filter((w) => !is.words.includes(w));
  clicks.push({ ...click, changed: is.url !== was.url || fresh.length || gone.length ? { ...(is.url !== was.url && { url: is.url }), fresh, gone } : is.parts !== was.parts ? "parts" : !is.shot.equals(was.shot) && "looks" });
}
let clicked = null;   // the last click, until it is known what came of it
const fail = (step, t, why, words, more) => { errors.push(`${t.toFixed(3)}s ${step.do}: ${words}`); failed.push({ is: step.is, why, ...more }); return { b: null, skipped: true }; };
const glance = () => picture(page, { scale: "css" });
const unfit = (text = "") => eyes?.((text) => secondUnit.unfit(text), text);   // why nothing may be typed where the text cursor is
// What a wheel turns: the page, or the largest part of it that scrolls when the page itself doesn't.
const scroller = () => page.evaluateHandle(() => {
  const root = document.scrollingElement, size = (e) => e.clientWidth * e.clientHeight, turns = (e) => e.scrollHeight > e.clientHeight + 1;
  return turns(root) ? root : [...document.querySelectorAll("*")].filter((e) => turns(e) && /auto|scroll/.test(getComputedStyle(e).overflowY)).sort((a, b) => size(b) - size(a))[0] ?? root;
});

async function act(step, t, live) {
  const pointer = ["hover", "click", "type", "drag"].includes(step.do) && step.target;
  if (REHEARSE && step.target && step.do !== "mark") {
    const all = await meant(step.target);
    if (all.length !== 1) return fail(step, t, all.length ? "many" : "none", `${step.target} fits ${all.length} things`, { among: all.length ? all : await close(step.target) });
    step.target = all[0].target;
  }
  const b = step.target ? await box(step.target) : null;
  if (step.target && !b && step.do !== "mark") return fail(step, t, "none", `target not found: ${step.target}`);
  if (pointer) {
    if (REHEARSE) {
      const spot = await reach(step.target), middle = centre(b);
      if (spot === "off") return fail(step, t, "off", `out of view: ${step.target}`, { by: Math.round(middle.y - VIEW.height / 2) });
      if (!spot) return fail(step, t, "covered", `something covers ${step.target}`, { among: await sure([await ask("hit", middle)]) });
      if (Math.hypot(spot.x - 0.5, spot.y - 0.5) > 0.01) step.aim = spot;
    }
    const c = centre(b, step.aim);
    if (!inView(c)) return fail(step, t, "off", `target centre off screen (${Math.round(c.x)}, ${Math.round(c.y)}): ${step.target}`, { by: Math.round(c.y - VIEW.height / 2) });
    if (!(await hits(step.target, c))) { warnings.push(`${t.toFixed(3)}s ${step.do}: something covers the centre of ${step.target}`); }
    await release();
    mouse = c;
    await page.mouse.move(c.x, c.y);
    if (shot.patient && !live) for (let i = 0; i < 15; i++) await tick(16);   // what shows under the hand is there before it presses
  }
  if (REHEARSE && step.do === "click") { const { name, html, component, box } = await ask("hit", mouse); clicked = { is: step.is, at: t, point: { ...mouse }, words: name, html, component, box, was: await state() }; }
  if (step.do === "click") { await page.mouse.down(); held = { at: t + (step.hold ?? 0.12) }; }
  // "drag": press on the target, glide the mouse to `to` (CSS px) over `dur` on the drawn pointer's cubic, release
  if (step.do === "drag") {
    const from = { ...mouse }, to = { x: step.to.x, y: step.to.y }, dur = step.dur ?? 0.8;
    await page.mouse.down();
    const each = async (now) => {
      const k = Math.min(1, (now - t) / dur), e = ease(k);
      mouse = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e };
      await page.mouse.move(mouse.x, mouse.y);
      if (k >= 1) { await page.mouse.up(); return true; }
      return false;
    };
    if (live) pending.push({ step, what: () => "drag stopped before its end", fn: each });
    else { await page.mouse.move(to.x, to.y, { steps: 12 }); await page.mouse.up(); mouse = to; }
  }
  if (step.do === "type") {
    await page.mouse.click(mouse.x, mouse.y);
    const why = await unfit(step.text);
    if (why) return fail(step, t, why, `nothing may be typed into ${step.target}`);
    if (step.clear) { await page.keyboard.press("ControlOrMeta+A"); await page.keyboard.press("Backspace"); }
    const chars = [...(step.text ?? "")], cps = step.cps ?? 22;
    let typed = 0;
    const each = async (now) => {
      const due = Math.min(chars.length, Math.floor((now - t) * cps + 1e-6) + 1);
      while (typed < due) await page.keyboard.type(chars[typed++]);
      return typed >= chars.length;
    };
    if (live) pending.push({ step, what: () => `type "${step.text}" stopped at ${typed}/${chars.length} chars`, fn: each });
    else await page.keyboard.type(step.text ?? "");
  }
  if (step.do === "press") {
    if (!/^(Enter|Tab|Escape)$/.test(step.key) && await unfit() === "secret") return fail(step, t, "secret", "nothing may be typed there");
    await page.keyboard.press(step.key);
  }
  if (step.do === "set") {
    const field = page.locator(step.target).first();
    if (REHEARSE) { await field.focus({ timeout: 5000 }).catch(() => {}); if (await unfit(step.value) === "secret") return fail(step, t, "secret", `nothing may be set in ${step.target}`); }
    let off = false;
    await (await field.evaluate((e) => e.localName === "select") ? field.selectOption({ label: step.value }, { timeout: 5000 }) : field.fill(step.value, { timeout: 5000 })).catch(() => { off = true; });
    if (off) return fail(step, t, "value", `${step.target} can’t be "${step.value}"`, REHEARSE && { choices: await field.evaluate((e) => [...e.options ?? []].map((o) => o.label).slice(0, 20)) });
  }
  if (step.do === "scroll" && step.to) await (step.target ? page.locator(step.target).first() : page.locator("html")).evaluate((el, to) => (el === document.documentElement ? document.scrollingElement : el).scrollTo({ left: to.x, top: to.y, behavior: "instant" }), step.to);
  else if (step.do === "scroll") {
    const by = step.by ?? 300, dur = step.dur ?? 0.6;
    let done = 0;
    const loc = step.target ? page.locator(step.target).first() : null, main = !loc && await scroller();
    const scrollBy = (d) => loc
      ? loc.evaluate((el, d) => (el.scrollHeight > el.clientHeight ? el : document.scrollingElement).scrollBy({ top: d, behavior: "instant" }), d)
      : main.evaluate((el, d) => el.scrollBy({ top: d, behavior: "instant" }), d);
    const each = async (now) => {
      const k = Math.min(1, (now - t) / dur), want = Math.round(by * ease(k)), d = want - done;
      done = want; if (d) await scrollBy(d);
      return k >= 1;
    };
    if (live) pending.push({ step, what: () => `scroll stopped at ${done}/${by}px`, fn: each }); else await scrollBy(by);
  }
  if (step.do === "wait") await tick(step.ms ?? 1000);
  return { b, skipped: false };
}

// Setup: not recorded. Each step then settles for half a second of page time.
if (PROFILE) await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
let patience = 120;   // for all of them: a page that has lost many of its parts is not the same any more
// A page written for the film begins with its scene: what comes in on it by itself would be over by then.
const settle = async (times, ms) => { for (let i = 0; i < times; i++) await tick(shot.card && !shot.setup?.length ? 0 : ms); };
if (REHEARSE) await settle(15, 100);   // time to find out who is there
const away = REHEARSE && ([401, 403, 407].includes(status) || await sentAway(page, shot.url)), lost = away || status >= 400;
for (const s of lost ? [] : shot.setup ?? []) {
  // What a person waited for may still be on its way. That takes real time, and the page's own.
  if ((PROFILE || shot.patient) && s.target) for (let i = 0; i < 40 && patience > 0 && !(REHEARSE ? (await meant(s.target)).length : await box(s.target)); i++, patience--) { await tick(100); await real(PROFILE ? 100 : 20); }
  await act(s, 0, false);
  if (shot.patient) await release();   // a click is only one when the button is up again
  for (let i = 0, all = 0; i < 30 && all < 300; i++, all++) { const before = came; await tick(16); if (came > before) i = 0; }   // what has just come may still have to be built in
  await release();
  if (clicked) { await after(clicked); clicked = null; }
  if (REHEARSE && failed.length) break;
}
await settle(30, 16);
const astray = failed.length > 0;   // a step on the way there didn't work, so this may not be the page it should be
const signIn = PROFILE && await page.locator("input[type=password]").count() > 0;

// The clip, in CSS px, kept inside the viewport (a screenshot can't see outside it).
let clip = { x: 0, y: 0, ...VIEW };
if (typeof shot.clip === "string") { const b = await box(shot.clip); if (b) clip = { x: b.x, y: b.y, width: b.width, height: b.height }; else errors.push(`clip target not found: ${shot.clip}`); }
else if (shot.clip) clip = shot.clip;
const cx0 = Math.max(0, Math.round(clip.x)), cy0 = Math.max(0, Math.round(clip.y));
const cx1 = Math.min(VIEW.width, Math.round(clip.x + clip.width)), cy1 = Math.min(VIEW.height, Math.round(clip.y + clip.height));
if (cx0 !== Math.round(clip.x) || cy0 !== Math.round(clip.y) || cx1 !== Math.round(clip.x + clip.width) || cy1 !== Math.round(clip.y + clip.height)) warnings.push("clip was cut to the viewport");
clip = { x: cx0, y: cy0, width: cx1 - cx0, height: cy1 - cy0 };
const toPlate = (p) => ({ x: (p.x - clip.x) * SCALE, y: (p.y - clip.y) * SCALE });

const steps = [...(shot.steps ?? [])].sort((a, b) => a.at - b.at);
const pointerSteps = steps.filter((s) => ["hover", "click", "type", "drag"].includes(s.do) && s.target || s.do === "move" || s.do === "leave");
let glide = null;   // the real mouse's current glide: { from, to, t0, t1, step }
let lastPointerAt = -Infinity;
const events = [];
let next = 0, last = 0;
const lastT = (TOTAL - 1) / FPS;
const things = async () => sure(await ask("things")), markOf = ({ name, target, box: b }, f) => ({ at: +(f / FPS).toFixed(4), frame: f, do: "mark", target, name, text: null, box: { x: (b.x - clip.x) * SCALE, y: (b.y - clip.y) * SCALE, w: b.w * SCALE, h: b.h * SCALE }, pointer: toPlate(mouse) });
let there = [], first = null, moves = false;
for (let f = 0; f < (lost || (REHEARSE && astray) ? 0 : TOTAL); f++) {
  const t = f / FPS;
  // Glide the real mouse toward the next pointer target over the lead window, on the drawn pointer's path.
  const upcoming = pointerSteps.find((s) => s.at > t + 1e-6 && !s.__glided);
  if (upcoming && !glide && t >= Math.max(lastPointerAt, upcoming.at - LEAD) - 1e-6) {
    // a target that only appears after the current click (a row an expand reveals) is retried each frame; once it
    // exists, the real mouse joins the drawn pointer's glide at its current progress, so hover states leave with it
    upcoming.__t0 ??= t;
    if (REHEARSE && upcoming.target && !SELECTOR.test(upcoming.target) && f % 6 === 0) { const all = await meant(upcoming.target); if (all.length === 1) upcoming.target = all[0].target; }
    let to = null;
    if (upcoming.do === "move") to = { x: upcoming.x, y: upcoming.y };
    else if (upcoming.do === "leave") to = { x: mouse.x, y: VIEW.height + 40 };
    else { const b = await box(upcoming.target); if (b) to = centre(b, upcoming.aim); }
    // the very first glide rises straight up from below the frame, as the drawn pointer does
    if (to) {
      upcoming.__glided = true;
      glide = { from: lastPointerAt === -Infinity ? { x: to.x, y: VIEW.height + 40 } : { ...mouse }, to, t0: upcoming.__t0, t1: upcoming.at };
    }
  }
  if (glide) {
    if (held && glide) await release();
    const k = ease((t - glide.t0) / Math.max(1e-6, glide.t1 - glide.t0));
    mouse = { x: glide.from.x + (glide.to.x - glide.from.x) * k, y: glide.from.y + (glide.to.y - glide.from.y) * k };
    await page.mouse.move(mouse.x, mouse.y);
    if (t >= glide.t1 - 1e-6) glide = null;
  }
  while (next < steps.length && steps[next].at <= t + 1e-6) {
    const s = steps[next++];
    if (clicked && s.do !== "mark") { await after(clicked); clicked = null; }
    if (s.do === "move" || s.do === "leave") {
      mouse = s.do === "move" ? { x: s.x, y: s.y } : { x: mouse.x, y: VIEW.height + 40 };
      await release(); await page.mouse.move(mouse.x, mouse.y); glide = null; lastPointerAt = s.at;
      events.push({ at: +t.toFixed(4), frame: f, do: s.do, target: null, name: s.name ?? null, text: null, box: null, pointer: toPlate(mouse) });
      continue;
    }
    const { b, skipped } = await act(s, t, true);
    if (["hover", "click", "type", "drag"].includes(s.do) && s.target) { lastPointerAt = s.at + (s.do === "drag" ? s.dur ?? 0.8 : 0); glide = null; }
    if (skipped && s.do !== "mark") continue;
    events.push({
      at: +t.toFixed(4), frame: f, do: s.do, target: s.target ?? null, name: s.name ?? null, text: s.text ?? null,
      hold: s.do === "click" ? (s.hold ?? 0.12) : undefined,
      ...(s.do === "drag" ? { to: toPlate(s.to), dur: s.dur ?? 0.8 } : {}),
      box: b ? { x: (b.x - clip.x) * SCALE, y: (b.y - clip.y) * SCALE, w: b.width * SCALE, h: b.height * SCALE } : null,
      pointer: toPlate(mouse),
    });
  }
  if (held && held.at <= t + 1e-6) await release();
  for (let i = pending.length - 1; i >= 0; i--) if (await pending[i].fn(t)) pending.splice(i, 1);
  const nowMs = Math.round(((f + 1) * 1000) / FPS);
  await tick(nowMs - last);
  last = nowMs;
  if (ONLY) break;
  if (REHEARSE && f) {
    if (failed.length) break;
    if (clicked && (t >= clicked.at + 1 || f === TOTAL - 1)) { await after(clicked); clicked = null; }
    if (!moves && (f % Math.ceil(FPS / 4) === 0 || f === TOTAL - 1)) moves = !first.equals(await glance());
    continue;
  }
  if (REHEARSE) { first = await glance(); there = await things(); events.push(...there.map((e) => markOf(e, 0))); }
  await picture(page, { path: `${out}/f${String(f).padStart(5, "0")}.png`, clip });
  if (!f) await writeElements(page, clip, out, !!PROFILE);
  if (iso) {
    await page.evaluate(() => document.documentElement.classList.add("__iso"));
    await picture(page, { path: `${iso.out}/f${String(f).padStart(5, "0")}.png`, clip, omitBackground: true });
    await page.evaluate(() => document.documentElement.classList.remove("__iso"));
    await page.waitForTimeout(20);   // Chrome re-settles hover after the toggle before the next frame is driven
  }
}
if (ONLY) {   // the boxes must fit the frames that are there, so what was marked in frame 0 has to be where it was
  const was = JSON.parse(readFileSync(`${out}/events.json`, "utf8")).events.filter((e) => e.do === "mark" && !e.frame && e.box);
  const moved = was.filter(({ name, box }) => { const now = events.find((e) => e.name === name)?.box; return !now || Object.keys(box).some((k) => Math.abs(now[k] - box[k]) > 2 * SCALE); });
  if (!moved.length) console.log(`${await writeElements(page, clip, out, !!PROFILE)} elements in ${out}/elements.json${was.length ? "" : "\nThis video has no marks to compare the page with. If the outlines don’t fit the picture, the page has changed since: film it again."}`);
  else console.error(`The page is not as it was filmed: ${moved.map((e) => `"${e.name}"`).join(", ")} ${moved.length > 1 ? "are" : "is"} somewhere else now, or gone. Nothing was changed.`);
  await browser.close();
  process.exit(moved.length ? 1 : 0);
}
for (const s of steps.slice(next)) errors.push(`step at ${s.at}s (${s.do}) is after the last frame (${lastT.toFixed(3)}s): extend "duration"`);
for (const p of pending) { errors.push(`unfinished at the end: ${p.what()}`); failed.push({ is: p.step.is, why: "unfinished" }); }
let rehearsed = null;
if (REHEARSE) {
  const now = lost ? [] : await things(), names = new Set(there.map((e) => e.name)), later = there.length ? now.filter((e) => !there.some((t) => t.target === e.target || (t.name === e.name && ["x", "y", "w", "h"].every((k) => Math.abs(t.box[k] - e.box[k]) < 1)))) : [];   // a tab that is on now is still the same tab
  for (const e of later) { const { name } = e; for (let n = 2; names.has(e.name); n++) e.name = `${name} ${n}`; names.add(e.name); events.push(markOf(e, TOTAL - 1)); }
  await picture(page, { path: `${out}/look.jpg`, type: "jpeg", quality: 70, scale: "css" });
  rehearsed = { failed, targets: [...shot.setup ?? [], ...steps].filter((s) => s.is && s.target).map(({ is, target, aim }) => ({ is, target, aim })), clicks, status: lost ? status : 200, away, moves, things: there.length ? there : now, later, url: page.url(), password: await page.locator("input[type=password]:visible").count() > 0,
    ...await page.evaluate(() => ({ title: document.title, site: document.querySelector('meta[property="og:site_name"]')?.content ?? "" })), scroll: await (await scroller()).evaluate((e) => [e.scrollTop, e.clientHeight, e.scrollHeight].map(Math.round)) };
}

for (const dir of [out, iso?.out].filter(Boolean)) {
  writeFileSync(`${dir}/events.json`, JSON.stringify({ fps: FPS, scale: SCALE, lead: LEAD, frames: REHEARSE ? 1 : TOTAL, size: { w: clip.width * SCALE, h: clip.height * SCALE }, clip, events }, null, 1));
  writeFileSync(`${dir}/report.json`, JSON.stringify({ url: shot.url, frames: TOTAL, fps: FPS, clip, isolate: iso?.targets ?? null, ...(PROFILE && { signIn }), ...(astray && { astray }), errors, warnings, ...rehearsed }, null, 1));
}
console.log(JSON.stringify({ out, frames: TOTAL, fps: FPS, size: `${clip.width * SCALE}x${clip.height * SCALE}`, events: events.length, errors, warnings }));
await browser.close();
