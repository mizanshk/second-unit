// The picture of a page that is open in the browser window, as it stands: scrolled where it is, with its menus open and
// what shows under the hand. Written as capture.mjs writes a plate of one frame, so everything else can use it as one.
import { execFile } from "node:child_process";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { writeElements } from "../../engine/capture/elements.mjs";
import { namedElements, PAGE, trouble } from "./make.mjs";
import { run as program } from "./run.mjs";

export const SHARP = 6, MOVING = 4;   // picture px for one of the page's: a page that moves has 300 pictures
const PATIENCE = 20000, FIRST = 5000, wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
export function within(work, ms = PATIENCE) {
  if (ms === Infinity) return work;
  let timer;
  return Promise.race([work, new Promise((_, no) => { timer = setTimeout(() => no(trouble("The page doesn’t answer", "It may be busy, or show a message that waits for you. Look at it, then click Film this again.")), ms); })]).finally(() => clearTimeout(timer));
}

// tab: { cdp, run, metrics, shown }. run calls a function in the studio's own world on the page, out of the page's reach.
export async function takeStill({ cdp, run, metrics, shown }, out, { url, seen, signal }) {
  const send = (method, params) => within(cdp.send(method, params)), shoot = async (format, more) => Buffer.from((await send("Page.captureScreenshot", { format, captureBeyondViewport: false, ...more })).data, "base64");
  const mouse = (p) => send("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x * shown(), y: p.y * shown() });
  try {
    await within(run(() => secondUnit.work(true)), FIRST);   // a page that is busy, or shows a message, doesn't take long to be found out
    // The hand went to the button, or out of the window. It goes back to where it last was, and what shows there comes back.
    const { place, way, away } = await run(() => secondUnit.pose());
    if (away) { for (const p of way) { await mouse(p); await wait(500); } await mouse(place ?? { x: PAGE.width / 2, y: PAGE.height + 40 }); if (place) await wait(900); }
    await send("Input.setIgnoreInputEvents", { ignore: true });
    await run(() => { secondUnit.hide(); secondUnit.quiet(true); });
    const running = await run(goesOn);
    await send("Animation.enable"); await send("Animation.setPlaybackRate", { playbackRate: 0 });

    await metrics(SHARP);
    await run(sharpened);
    const clip = { x: 0, y: 0, ...PAGE }, veiled = { evaluate: (f, arg) => run(`secondUnit.veil((${f})(${JSON.stringify(arg) ?? ""}))`), within: { evaluate: async (f) => (await send("Runtime.evaluate", { expression: `(${f})()`, returnByValue: true })).result.value ?? [] } };
    const marks = (await run(`secondUnit.veil((${namedElements})()).filter((e) => e.name !== "Text").map((e) => { const at = document.querySelector(e.target), r = at.getBoundingClientRect(); return { ...e, target: secondUnit.targetOf(at), box: { x: r.x, y: r.y, w: r.width, h: r.height } }; })`));
    const fields = await run(() => document.querySelectorAll("input[type=password]").length > 0);
    signal?.throwIfAborted();
    await mkdir(out, { recursive: true });
    await writeElements(veiled, clip, out, true);
    const picture = await shoot("png");   // right after what is on it was read: a message may be gone in a moment
    await metrics();
    const jpg = await shoot("jpeg", { quality: 80 });
    seen?.(jpg);
    // What moves without being an animation: videos, drawings, moving pictures, things moved by a script.
    let moves = running;
    for (let i = 0, before = await shoot("png"); i < 3 && !moves; i++) { await wait(300); const now = await shoot("png"); moves = i > 0 && !now.equals(before); before = now; }

    const scale = moves ? MOVING : SHARP, big = (b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v * scale])), frame = join(out, "f00000.png");
    await writeFile(frame, picture);
    if (moves) {   // as sharp as the pictures that will follow it
      await promisify(execFile)("ffmpeg", ["-y", "-v", "error", "-i", basename(frame), "-vf", `scale=${PAGE.width * scale}:${PAGE.height * scale}:flags=area`, "small.png"], { cwd: out, signal });
      await rename(join(out, "small.png"), frame);
    }
    const events = marks.map(({ name, target, box }) => ({ at: 0, frame: 0, do: "mark", target, name, text: null, box: big(box), pointer: big(place ?? { x: PAGE.width / 2, y: PAGE.height + 40 }) }));
    await writeFile(join(out, "events.json"), JSON.stringify({ fps: 60, scale, lead: 0.55, frames: 1, size: { w: PAGE.width * scale, h: PAGE.height * scale }, clip, events }, null, 1));
    await writeFile(join(out, "report.json"), JSON.stringify({ url: url(), frames: 1, fps: 60, clip, isolate: null, signIn: fields, errors: [], warnings: [] }, null, 1));
    await program(["engine/tools/manifest.mjs", out], { signal });
    return { moves, scale, picture: jpg, marks: marks.map(({ name, target, size }) => ({ name, target, size })), ...await run(() => ({ title: document.title, site: document.querySelector('meta[property="og:site_name"]')?.content ?? "" })) };
  } finally {   // as it was, for whoever goes on with it. A page that doesn't answer does all of it once it does
    const back = [metrics(), cdp.send("Animation.setPlaybackRate", { playbackRate: 1 }), cdp.send("Animation.disable"), cdp.send("Input.setIgnoreInputEvents", { ignore: false }), run(() => { secondUnit.quiet(false); secondUnit.show(); }, null, Infinity)];
    await Promise.race([Promise.allSettled(back), wait(1500)]);
  }
}

// ---------- inside the page ----------
// Whether an animation in view goes on for longer than a moment.
function goesOn() {
  return document.getAnimations().some((a) => {
    const { endTime } = a.effect?.getComputedTiming() ?? {}, e = a.effect?.target, r = e?.getBoundingClientRect();
    return a.playState === "running" && !(a.timeline && !(a.timeline instanceof DocumentTimeline)) && endTime - (a.currentTime ?? 0) > 2000 && r?.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && e.checkVisibility({ visibilityProperty: true, opacityProperty: false });
  });
}
// Pictures and fonts may come again in a larger size.
async function sharpened() {
  const drawn = () => new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); setTimeout(ok, 500); }), inView = (i) => { const r = i.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  await drawn();
  // The browser only looks for a larger one when it is told of the pictures again.
  for (const i of document.images) if (inView(i)) for (const from of [...(i.parentElement?.localName === "picture" ? i.parentElement.querySelectorAll("source[srcset]") : []), i]) if (from.srcset) from.setAttribute("srcset", from.getAttribute("srcset"));
  for (const end = performance.now() + 8000; performance.now() < end && [...document.images].some((i) => !i.complete && inView(i));) await new Promise((ok) => setTimeout(ok, 60));
  await Promise.all([...document.images].filter((i) => i.complete && i.naturalWidth && inView(i)).map((i) => Promise.race([i.decode().catch(() => {}), new Promise((ok) => setTimeout(ok, 2000))])));
  await drawn();
}
