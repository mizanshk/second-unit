// Render a shot, frame by frame, in headless Chrome on the real GPU.
//   node engine/render.mjs films/my-film --still 120 --out out/f120.png [--samples N] [--size 1920x1080]
//   node engine/render.mjs films/my-film --still 0,45,100 --out out/stills/f%03d.png     (several stills in one run; .jpg for small ones)
//   node engine/render.mjs films/my-film --out out/shot-4k.mp4 [--from a --to b]         (frames a..b, inclusive)
//   Frames are counted from 0 through all the scenes of the film.
//   --mark '[[{"x":0,"y":0,"w":90,"h":40}],[]]' outlines boxes of the page in the stills, a list for each of them. In their
//   --out %i stands for a still's place in the list, as two of them may show the same frame
//   --shot other.json picks another shot in the film folder. --shot and --out are relative to the film folder.
//   --progress adds a line of JSON per frame, {"done":1,"total":300}, or {"error":"why it failed"}, and stops the
//   render when stdin closes
//   --kind low|medium|high is how the studio renders: how hard the video is packed, and its song brought to an even
//   loudness. Left out, it is packed as for high and the song keeps its own level.
//   --tag puts "Made with Second Unit" into the corner for the last moment of the video. Stills never have it
//   --set changes a value of the shot, any of them: --set lens.samples=32 --set field.center=#1c1917 --set 'keys=[…json…]'
import { createServer } from "node:http";
import { mkdtemp, readFile, writeFile, mkdir, stat } from "node:fs/promises";
import { rmSync } from "node:fs";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";
import { writeSound } from "./music.mjs";
import { broughtOver, framesOf, momentOf, scenesOf } from "./scenes.js";
import { tagAt } from "./tag.js";

const ROOT = dirname(import.meta.dirname), LIB = "/node_modules/three/", THREE = dirname(dirname(fileURLToPath(import.meta.resolve("three"))));   // in a package that was installed it lies beside it, not in it
const { values: arg, positionals } = parseArgs({ allowPositionals: true, options: { shot: { type: "string", default: "shot.json" }, out: { type: "string" }, still: { type: "string" }, mark: { type: "string" },
  samples: { type: "string" }, size: { type: "string" }, from: { type: "string" }, to: { type: "string" }, progress: { type: "boolean", default: false }, kind: { type: "string" }, tag: { type: "boolean", default: false }, set: { type: "string", multiple: true, default: [] } } });
if (!arg.out || positionals.length !== 1) { console.error("usage: node engine/render.mjs <video folder> --out <file> [--still n]"); process.exit(2); }
const FILM = resolve(positionals[0]);
// low: quick to make, to judge timing. medium: small enough to post. high: the best there is.
const PACKED = { low: ["23", "veryfast", "160k"], medium: ["20", "slow", "192k", "-maxrate", "12M", "-bufsize", "24M"], high: ["14", "slow", "256k"] };
const [crf, preset, soundRate, ...cap] = PACKED[arg.kind ?? "high"] ?? PACKED.high;

// However it fails, the studio hears why in one line; the terminal gets the whole error.
process.on("uncaughtException", (e) => {
  console.error(e);
  const line = String(e?.message ?? e).split("\n").find((l) => l.trim()) ?? "";
  if (arg.progress) console.log(JSON.stringify({ error: line.trim().replace(/^(\w+\.\w+: |\w*Error: )+/, "") }));
  process.exitCode = 1;
  setTimeout(() => process.exit(1), 100);   // time for the lines to be written
});

const shot = broughtOver(JSON.parse(await readFile(resolve(FILM, arg.shot), "utf8")));
const set = (path, value) => {
  const parts = path.split("."), last = parts.pop();
  let o = shot;
  for (const p of parts) o = o[p] ??= {};
  o[last] = value;
};
for (const s of arg.set) {
  const i = s.indexOf("="), raw = s.slice(i + 1);
  let value = raw;
  try { value = JSON.parse(raw); } catch { /* a plain string */ }
  set(s.slice(0, i), value);
}
if (arg.size) set("size", arg.size.split("x").map(Number));
if (arg.samples) set("lens.samples", Number(arg.samples));

// A frames.json left over from an earlier capture would show the wrong plate frames without any error.
for (const plateDir of new Set(scenesOf(shot).map((scene) => resolve(FILM, scene.plate.dir)))) {
  const modified = async (f) => (await stat(resolve(plateDir, f)).catch(() => null))?.mtimeMs ?? 0;
  if (await modified("frames.json") <= await modified("report.json")) throw new Error(`one of its scenes isn’t ready yet. Ask your agent to get the video ready: node engine/tools/manifest.mjs '${plateDir.replaceAll("'", `'\\''`)}'`);
}

// The engine, three and the film folder under /film/, plus one POST route the page uses to hand back a frame's PNG bytes. Only
// the browser that is started below gets an answer: it has the key, and nothing else on this computer does.
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif" };
const KEY = randomUUID();
let receive;
async function answer(req, res) {
  if (req.headers.cookie !== `key=${KEY}`) return res.writeHead(403).end();
  if (req.method === "POST" && req.url === "/__frame") {
    const parts = [];
    for await (const c of req) parts.push(c);
    res.end();
    return receive(Buffer.concat(parts));
  }
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname), from = [["/film/", FILM], [LIB, THREE], ["/engine/", join(ROOT, "engine")]].find(([start]) => path.startsWith(start));
  const file = from && resolve(from[1], path.slice(from[0].length));
  if (!file?.startsWith(from[1] + sep)) return res.writeHead(403).end();
  try { const body = await readFile(file); res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" }).end(body); }
  catch { res.writeHead(404).end(); }
}
const server = createServer((req, res) => { answer(req, res).catch(() => { if (!res.headersSent) res.writeHead(400); res.end(); }); });   // whatever it is asked, the render goes on
await once(server.listen(0, "127.0.0.1"), "listening");
const origin = `http://127.0.0.1:${server.address().port}`;

// Stopped early: leave no half-written file, encoder or browser behind.
let browser, ff, temp;
const stop = async () => {
  ff?.kill("SIGKILL");
  rmSync(resolve(FILM, arg.out), { force: true });
  if (temp) rmSync(temp, { recursive: true, force: true });
  await browser?.close().catch(() => {});
  process.exit(143);
};
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, stop);
if (arg.progress) { process.stdin.on("end", stop).resume(); process.stdin.unref?.(); }
const report = (done, total) => { if (arg.progress) console.log(JSON.stringify({ done, total })); };

// A video gets the shot's song and its clicks. They are made ready first, so a song that can't be used is known before any frame is drawn.
const from = Number(arg.from ?? 0), to = Number(arg.to ?? framesOf(shot) - 1);
let sound = null;
if ((shot.music || shot.clicks) && arg.still === undefined) {
  temp = await mkdtemp(join(tmpdir(), "second-unit-sound-"));
  try { const file = join(temp, "sound.wav"); if (await writeSound(FILM, shot, file, from, to + 1, !!arg.kind)) sound = file; }
  catch (e) { rmSync(temp, { recursive: true, force: true }); throw e; }
}

browser = await chromium.launch({ channel: "chrome", chromiumSandbox: true, headless: true, args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
try {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  await context.addCookies([{ name: "key", value: KEY, url: origin, httpOnly: true, sameSite: "Strict" }]);
  const page = await context.newPage();
  page.on("pageerror", (e) => console.error("page:", e.message));
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && console.error("page:", m.text()));
  await page.goto(`${origin}/engine/stage/index.html`);
  await page.waitForFunction(() => window.film);
  await page.evaluate((shot) => film.load(shot, { baseUrl: "/film/", plates: "full" }), shot);
  const info = await page.evaluate(() => film.info());
  console.log(JSON.stringify(info));
  if (/swiftshader|software|llvmpipe/i.test(info.renderer)) throw new Error("Chrome can’t use this Mac’s graphics chip right now. Try again, and restart the Mac if it keeps happening");

  const marks = JSON.parse(arg.mark ?? "[]");
  const grab = async (n, boxes = []) => {
    const bytes = new Promise((ok) => { receive = ok; });
    const at = momentOf(shot, n), tagged = arg.tag && arg.still === undefined ? tagAt(n, framesOf(shot), info.fps) : 0, drawMs = await page.evaluate(async ([n, type, boxes, at, plate, tagged]) => {
      const t = performance.now();
      await film.draw(n);
      const ms = performance.now() - t;
      let canvas = document.getElementById("c");
      if (boxes.length || tagged) {
        const { width, height } = canvas, over = Object.assign(document.createElement("canvas"), { width, height }), c = over.getContext("2d");
        c.drawImage(canvas, 0, 0); canvas = over;
        if (boxes.length) (await import("/engine/mark.js")).mark(c, film.rig(at), plate, boxes);
        if (tagged) (await import("/engine/tag.js")).tag(c, tagged);
      }
      const png = await new Promise((ok) => canvas.toBlob(ok, type, 0.88));
      await fetch("/__frame", { method: "POST", body: png });
      return ms;
    }, [n, /\.jpe?g$/.test(arg.out) ? "image/jpeg" : "image/png", boxes, at, scenesOf(shot)[at.scene].plate, tagged]);
    return { png: await bytes, drawMs };
  };

  const t0 = performance.now();
  let count = 0, drawn = 0;
  if (arg.still !== undefined) {
    const list = arg.still.split(",").map(Number);
    for (const n of list) {
      const out = resolve(FILM, dirname(arg.out), basename(arg.out).replace("%i", count).replace(/%0?(\d*)d/, (_, w) => String(n).padStart(Number(w) || 0, "0")));
      await mkdir(dirname(out), { recursive: true });
      const { png, drawMs } = await grab(n, marks[count]);
      await writeFile(out, png);
      count++; drawn += drawMs;
      report(count, list.length);
      console.log(`frame ${n} -> ${out} (draw ${(drawMs / 1000).toFixed(2)} s)`);
    }
  } else {
    const out = resolve(FILM, arg.out);
    await mkdir(dirname(out), { recursive: true });
    // The dark field spans only a few 8-bit chroma steps, and the grain is monochrome, so nothing hides them. Convert
    // at 16 bits, dither down with a fixed pattern, and keep it: finer chroma quantising, more bits for dark areas.
    ff = spawn("ffmpeg", ["-y", "-v", "error", "-f", "image2pipe", "-framerate", String(info.fps), "-c:v", "png", "-i", "-",
      ...(sound ? ["-i", sound, "-map", "0:v", "-map", "1:a", "-c:a", "aac", "-b:a", soundRate] : []),
      "-vf", "scale=in_range=full:out_range=tv:out_color_matrix=bt709:flags=lanczos+accurate_rnd+full_chroma_int,format=yuv420p16le,scale=sws_dither=bayer:flags=accurate_rnd,format=yuv420p,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709",
      "-c:v", "libx264", "-profile:v", "high", "-pix_fmt", "yuv420p", "-crf", crf, "-preset", preset, ...cap, "-x264-params", "chroma-qp-offset=-12:aq-mode=3",
      "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", out], { stdio: ["pipe", "inherit", "pipe"] });
    let said = "";   // ffmpeg's own words, for when it stops
    ff.stderr.on("data", (d) => { process.stderr.write(d); said = (said + d).slice(-4000); });
    ff.stdin.on("error", () => {});   // it stopped reading; how it ended says why
    const closed = new Promise((ok) => { ff.on("error", (e) => { said = e.code === "ENOENT" ? "this needs ffmpeg, which isn’t installed. Get it with “brew install ffmpeg”" : e.message; ok(1); }); ff.on("close", ok); });
    const stopped = (code) => new Error(said.trim().split("\n").at(-1) || `ffmpeg stopped (${code})`);
    for (let n = from; n <= to; n++) {
      const { png, drawMs } = await grab(n);
      if (!ff.stdin.write(png)) await Promise.race([new Promise((ok) => ff.stdin.once("drain", ok)), closed.then((code) => { throw stopped(code); })]);
      count++; drawn += drawMs;
      report(count, to - from + 1);
      if (count % 30 === 0 || n === to) console.log(`${count}/${to - from + 1}  ${((performance.now() - t0) / 1000 / count).toFixed(2)} s/frame`);
    }
    ff.stdin.end();
    const code = await closed;
    if (code) throw stopped(code);
    console.log(`wrote ${out}`);
  }
  const end = await page.evaluate(() => film.info());
  console.log(`plate uploads: ${end.uploads}, textures live at the end: ${end.liveTextures}`);
  console.log(`${count} frame(s): ${(drawn / 1000 / count).toFixed(2)} s/frame drawing, ${((performance.now() - t0) / 1000 / count).toFixed(2)} s/frame in all`);
} finally {
  await browser.close();
  server.close();
  if (temp) rmSync(temp, { recursive: true, force: true });
}
