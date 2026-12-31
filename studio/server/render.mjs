// One render at a time, as a child process. It works on a hidden file that gets its real name only once it is whole and
// ffprobe finds in it what was asked for. There are three kinds (KINDS); how each is packed is in engine/render.mjs.
import { spawn } from "node:child_process";
import { copyFile, link, lstat, mkdir, mkdtemp, open as openFile, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import { createInterface } from "node:readline";
import { clicksOf, run } from "../../engine/music.mjs";
import { broughtOver, framesOf } from "../../engine/scenes.js";
import { fault, plainly, problemIn, put, titleOf } from "./film.mjs";
import { needed } from "./make.mjs";
import { sweep, unfinished } from "./run.mjs";
import { rendersFolder, settings } from "./settings.mjs";
import { fileWords, takeFileName } from "./takes.mjs";

const PROJECT = join(import.meta.dirname, "..", "..");
// short: the shorter side of the picture in px, whatever its shape. samples: the most the lens takes.
export const KINDS = { low: { short: 540, samples: 32 }, medium: { short: 1080 }, high: { short: 2160 } };

// The shapes a film can have. A shot's shape is its "size"; shapeSize gives it another one, as large as before.
export const SHAPES = { "16:9": [16, 9], "9:16": [9, 16], "1:1": [1, 1], "4:5": [4, 5] };
const even = (v) => 2 * Math.round(v / 2);
const scaled = ([w, h], short) => [even(w * short / Math.min(w, h)), even(h * short / Math.min(w, h))];
export function shapeSize(shape, size) {
  if (!Object.hasOwn(SHAPES, shape)) throw fault(422, `the shape is one of ${Object.keys(SHAPES).join(", ")}`);
  return scaled(SHAPES[shape], Math.min(...size));
}
// The name of a size's shape, or the size itself for one that has none.
export const shapeOf = ([w, h]) => Object.keys(SHAPES).find((name) => Math.abs(SHAPES[name][0] / SHAPES[name][1] - w / h) < 0.01) ?? `${w} × ${h}`;
export const sizeOf = (shot, kind) => scaled(shot.size, KINDS[kind].short);

// What ffprobe finds in a rendered file, or an error that says what is not as asked. frames: left out for a picture.
export async function checkRender(path, { width, height, fps, frames, sound }) {
  let said = "";
  await run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height,r_frame_rate,nb_frames,duration", "-of", "json", `file:${path}`], (d) => { said += d; })
    .catch((e) => { throw new Error(`the file can’t be read back: ${e.message}`); });
  const { streams = [] } = JSON.parse(said), video = streams.find((s) => s.codec_type === "video"), audio = streams.find((s) => s.codec_type === "audio");
  const wrong = (what) => { throw new Error(`the file didn’t come out right: ${what}`); };
  if (!video) wrong("it has no picture");
  if (video.width !== width || video.height !== height) wrong(`its picture is ${video.width} × ${video.height}, not ${width} × ${height}`);
  if (frames === undefined) return { width, height, seconds: null };
  const [a, b] = video.r_frame_rate.split("/"), seconds = Number(video.duration);
  if (Math.abs(a / b - fps) > 0.01) wrong(`it has ${Number((a / b).toFixed(3))} frames a second, not ${fps}`);
  if (Number(video.nb_frames) !== frames || Math.abs(seconds - frames / fps) > 0.05) wrong(`it has ${video.nb_frames} frames in ${seconds} s, not ${frames} in ${Number((frames / fps).toFixed(3))} s`);
  if (sound && !audio) wrong("it has no sound");
  if (sound && Math.abs(Number(audio.duration) - seconds) > 0.1) wrong(`its sound is ${audio.duration} s long, its picture ${seconds} s`);
  return { width, height, seconds };
}

// Renders a take that is open, with its file named for the film, the take and the kind. Without `shot` it is what
// shot.json holds, which needs no page. Without `score` its song is left out. tag: whether a video says in its last moment
// what it was made with. Returns what start() does.
export async function renderTake(render, film, takes, { kind = settings().quality, frame = null, score = true, tag = settings().tag, shot } = {}) {
  const text = await readFile(join(film, "shot.json"), "utf8").catch(() => null);
  if (!shot) {
    try { shot = broughtOver(JSON.parse(text)); } catch { throw fault(422, "shot.json can’t be read"); }
    const problem = await problemIn(film, shot);
    if (problem) throw fault(422, problem);
  }
  const n = await takes.open(text), take = (await takes.list(text)).find((t) => t.n === n) ?? { n, name: `Take ${n}` };
  if (!score) { const { music: _, ...rest } = shot; shot = rest; }
  return render.start(shot, kind, frame, tag, `${fileWords(titleOf(film)) || "video"}-${takeFileName(take)}`);
}

export function renders(film, send) {
  const out = join(film, "out"), list = join(out, ".elsewhere.json");   // the renders that went to a folder the person chose
  let job = null;   // { kind, child, done, total, left, cancelled, closed }
  const now = () => job && { kind: job.kind, done: job.done, total: job.total };

  // Returns once it has started. `done` is how it ends: { file, path, kind, width, height, seconds, bytes }, { error } or { cancelled }.
  async function start(shot, kind, frame, tag, name) {   // name: what the file's name starts with
    if (job) throw fault(409, "a render is already running");
    if (!Object.hasOwn(KINDS, kind) || !(frame === null || (Number.isInteger(frame) && frame >= 0 && frame < framesOf(shot)))) throw fault(422, "unknown kind or frame");
    const mine = job = { kind, done: 0, total: frame === null ? framesOf(shot) : 1, cancelled: false };
    const still = frame !== null, ext = still ? "png" : "mp4", working = join(out, `.rendering-${process.pid}.${ext}`);
    const [width, height] = sizeOf(shot, kind), most = KINDS[kind].samples;
    let temp, to;
    try {
      await needed();
      to = await rendersFolder(out);
      await mkdir(out, { recursive: true });
      await (await openFile(working, "w")).close();   // a folder that can't be written to is known before anything is drawn
      temp = await mkdtemp(join(tmpdir(), "second-unit-"));
      await writeFile(join(temp, "shot.json"), JSON.stringify(shot));
    } catch (e) { job = null; await rm(working, { force: true }).catch(() => {}); throw e; }
    if (mine.cancelled) { job = null; send("render", null); await Promise.all([rm(working, { force: true }), rm(temp, { recursive: true, force: true })]); return { done: Promise.resolve({ cancelled: true }) }; }

    // Its stdin stays open while the studio runs, so a studio that stops, however it stops, takes the render with it.
    const child = mine.child = spawn(process.execPath, [join(PROJECT, "engine", "render.mjs"), film, "--shot", join(temp, "shot.json"), "--out", working,
      "--size", `${width}x${height}`, "--kind", kind, "--progress", ...(most ? ["--samples", String(Math.min(most, shot.lens.samples))] : []), ...(still ? ["--still", String(frame)] : tag ? ["--tag"] : [])], { stdio: ["pipe", "pipe", "pipe"] });
    let errors = [], why = null;
    createInterface({ input: child.stdout }).on("line", (line) => {
      if (line.startsWith('{"error"')) why = JSON.parse(line).error;
      if (!line.startsWith('{"done"')) return;
      ({ done: mine.done, total: mine.total } = JSON.parse(line));
      send("render", now());
    });
    createInterface({ input: child.stderr }).on("line", (line) => { errors = [...errors, line].slice(-60); });
    send("render", now());

    const done = mine.closed = new Promise((ok) => {
      child.on("error", (e) => errors.push(`Error: ${e.message}`));
      child.on("close", async (code) => {
        let end;
        try {
          if (mine.cancelled) end = { cancelled: true };
          else if (code !== 0) end = { error: plainly({ message: (why || errorLine(errors)) ?? "it stopped without saying why. Try again, or ask your agent to look at it" }) };
          else {
            const found = await checkRender(working, { width, height, ...(!still && { fps: shot.fps, frames: mine.total, sound: !!shot.music || (await clicksOf(film, shot)).length > 0 }) });
            const stem = `${name}-${still ? `f${frame}-` : ""}${kind}`;
            let path = await claim(working, to, stem, ext).catch((e) => { if (to === out) throw e; });
            const missed = !path;   // the folder went away meanwhile, and the work must not
            path ??= await claim(working, out, stem, ext);
            if (!missed && to !== out) await put(list, JSON.stringify([path, ...await elsewhere()].slice(0, 20))).catch(() => {});   // only costs its place in the list
            end = { file: basename(path), path, missed, kind, tag: tag && !still, ...found, bytes: (await stat(path)).size };
          }
        } catch (e) { end = { error: plainly(e) }; }
        await Promise.all([rm(working, { force: true }), rm(temp, { recursive: true, force: true })]).catch(() => {});
        job = null;
        send("render", null); send("render-end", end);
        ok(end);
      });
    });
    return { done };
  }

  // The first free name, also among this film's renders in other folders, so that a name means one file. Neither link() nor
  // the copy, for another disk, replaces a file, so nothing already there is ever lost.
  async function claim(working, to, stem, ext) {
    const taken = new Set((await known()).map((f) => f.file)), copy = join(to, unfinished(".copying"));
    let copied = false;
    const bring = async (path) => {   // hidden too until it is whole
      if (!copied) { sweep(to, ".copying"); await copyFile(working, copy); copied = true; }
      await (await openFile(path, "wx")).close();   // takes the name, if it is free
      await rename(copy, path).catch(async (e) => { await rm(path, { force: true }); throw e; });
    };
    try {
      for (let i = 1; ; i++) {
        const name = `${stem}${i > 1 ? `-${i}` : ""}.${ext}`, path = join(to, name);
        if (taken.has(name)) continue;
        try {
          await link(working, path).catch((e) => { if (e.code === "EEXIST" || to === out) throw e; return bring(path); });
          return path;
        } catch (e) { if (e.code !== "EEXIST") throw e; }
      }
    } finally { await rm(copy, { force: true }).catch(() => {}); }
  }
  // The list lies in the film's folder, which may come from someone else, and what it names can be opened: so only videos and pictures.
  const elsewhere = () => readFile(list, "utf8").then(JSON.parse).then((all) => all.filter((path) => typeof path === "string" && isAbsolute(path) && /\.(mp4|png)$/.test(path))).catch(() => []);
  // This film's renders, newest first, with the time each was finished.
  async function known() {
    const names = (await readdir(out, { withFileTypes: true }).catch(() => [])).filter((e) => e.isFile() && !e.name.startsWith(".") && /\.(mp4|png)$/.test(e.name)).map((e) => e.name);
    const all = await Promise.all([...names.map((name) => join(out, name)), ...await elsewhere()].map(async (path) => { const info = await lstat(path).catch(() => null); return { file: basename(path), path, at: info?.isFile() && info.mtime, bytes: info?.size }; }));
    return all.filter((f) => f.at).sort((a, b) => b.at - a.at);
  }
  async function cancel() {
    if (!job) return;
    job.cancelled = true;
    job.child?.kill("SIGTERM");
    await job.closed;
  }
  // Only ever one of its own renders.
  async function open(file, ...how) {
    const it = (await known()).find((f) => f.file === file);
    if (!it) throw fault(404, "that render was moved or deleted");
    spawn("open", [...how, it.path], { stdio: "ignore" });
  }
  // A small picture of one, from its middle. Made once while the studio runs, and one after the other, since a frame of a large video takes a moment.
  const pictures = new Map();
  let last = Promise.resolve();
  async function picture(file) {
    const it = (await known()).find((f) => f.file === file);
    if (!it) throw fault(404, "that render was moved or deleted");
    const key = `${it.path} ${+it.at}`;
    if (!pictures.has(key)) pictures.set(key, last = last.catch(() => {}).then(() => draw(it.path)).catch((e) => { pictures.delete(key); throw e; }));
    return pictures.get(key);
  }
  return { now, start, recent: async () => (await known()).slice(0, 5), picture, cancel, reveal: (file) => open(file, "-R"), play: (file) => open(file) };
}

async function draw(path) {
  const video = path.endsWith(".mp4"), from = ["-v", "error", "-protocol_whitelist", "file,pipe", "-f", video ? "mov" : "png_pipe"], jpg = [];
  let said = "";
  if (video) await run("ffprobe", [...from, "-select_streams", "v:0", "-show_entries", "stream=nb_frames,duration", "-of", "json", `file:${path}`], (d) => { said += d; });
  const { nb_frames: many, duration } = video ? JSON.parse(said).streams[0] : {};
  await run("ffmpeg", [...from, ...(many > 1 ? ["-ss", String(Number(duration) / 2 || 0)] : []), "-i", `file:${path}`, "-frames:v", "1", "-vf", "scale=216:-2", "-q:v", "3", "-f", "mjpeg", "pipe:1"], (d) => { jpg.push(d); });
  return Buffer.concat(jpg);
}

// The line that says what went wrong, when a program could not say it itself: not a stack, nor the version of Node.
export function errorLine(lines) {
  const said = lines.map((l) => l.trim()).filter((l) => l && !/^(at |Node\.js v|node:|\^|[{}]|page: )/.test(l));
  return (said.find((l) => /^\w*Error\b.*: /.test(l)) ?? said.at(-1))?.replace(/^\w*Error\b[^:]*: /, "");
}
