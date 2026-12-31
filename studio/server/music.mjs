// The film's songs: files in its music/ folder, each with what was found out about it kept beside it.
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { link, mkdir, open, readFile, realpath, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, extname, isAbsolute, join, resolve, sep } from "node:path";
import { isSongName, READ, run, songPath, SOUND_RATE, soundArgs } from "../../engine/music.mjs";
import { listener, RATE } from "./beats.mjs";
import { fault, put } from "./film.mjs";

const MOST = 100e6, LONGEST = 660, KEPT = 1;   // bytes in a song; seconds of sound in one answer, for ten minutes and what the page asks for around them; how the notes beside a song are laid out
const TOO_BIG = "that score is larger than 100 MB", KINDS = "choose an MP3, M4A, WAV, AIFF, FLAC or OGG file";

// A name that is safe in any folder, as close to the one it was given as can be.
export function stemOf(given, none) {
  const clean = basename(given.normalize("NFC"), extname(given)).replace(/[/\\:*?"<>|\p{C}]+/gu, "-").replace(/^[.\s-]+|[.\s]+$/g, "");
  let stem = "";
  for (const c of clean) { if (Buffer.byteLength(stem + c) > 120) break; stem += c; }
  return stem.trim() || none;
}
function fileName(given) {
  const name = `${stemOf(given, "song")}${extname(given).toLowerCase()}`;
  if (!isSongName(name)) throw fault(415, `that file can’t be used: ${KINDS}`);
  return name;
}

export function musicOf(film, inTurn) {
  const folder = join(film, "music"), reading = new Map();

  const digest = async (path) => { const hash = createHash("sha256"); for await (const c of createReadStream(path)) hash.update(c); return hash.digest("hex"); };

  // Written under a hidden name until all of it is there and it is known to be a song.
  async function add(req, given) {
    if (Number(req.headers["content-length"]) > MOST) throw fault(413, TOO_BIG);
    try { return await take(req.iterator({ destroyOnReturn: false }), given); }
    finally { req.resume(); }   // a page hears the answer only once all it sent has been read
  }
  async function take(pieces, given) {
    const name = fileName(given), ext = extname(name);
    await mkdir(folder, { recursive: true });
    if (!(await realpath(folder)).startsWith(await realpath(film) + sep)) throw fault(409, "the music folder is outside the video’s folder");
    const temp = join(folder, `.adding-${randomUUID()}${ext}`), hash = createHash("sha256");
    try {
      const file = await open(temp, "wx");
      let size = 0;
      try {
        for await (const c of pieces) {
          if ((size += c.length) > MOST) throw fault(413, TOO_BIG);
          hash.update(c);
          await file.writeFile(c);
        }
      } finally { await file.close(); }
      let kind = "";
      await run("ffprobe", ["-v", "error", ...READ, "-select_streams", "a:0", "-show_entries", "stream=codec_type", "-of", "csv=p=0", `file:${temp}`], (d) => { kind += d; })
        .catch((e) => { if (/isn’t installed/.test(e.message)) throw e; });
      if (!kind.includes("audio")) throw fault(415, `that file can’t be read as a song: ${KINDS}`);
      const mine = hash.digest("hex"), stem = basename(name, ext);
      return await inTurn(async () => {
        for (let i = 1; ; i++) {   // the first free name, or the same song from before
          const free = `${stem}${i > 1 ? `-${i}` : ""}${ext}`, path = join(folder, free);
          try { await link(temp, path); return free; } catch (e) { if (e.code !== "EEXIST") throw e; }
          const there = await stat(path).catch(() => null);
          if (there?.isFile() && there.size === size && await digest(path) === mine) return free;
        }
      });
    } finally { await rm(temp, { force: true }); }
  }

  // The shot's "music" for a song anywhere on this computer, copied into the film as the page does it. had: what the shot
  // has now; its volume and fades stay. start: seconds into the song. at: seconds into the film at which it comes in.
  async function choose(path, given = {}, had) {
    if (typeof path !== "string") throw fault(422, "give the path of a song");
    const full = resolve(path.replace(/^~(?=\/|$)/, homedir()));
    if (!isAbsolute(path.replace(/^~/, homedir()))) throw fault(422, "give the song’s whole path, from / or ~");
    const wrong = Object.entries(given).find(([k, v]) => v !== undefined && !(["start", "at", "volume", "fadeIn", "fadeOut"].includes(k) && typeof v === "number" && Number.isFinite(v) && v >= 0 && (k !== "volume" || v <= 1)));
    if (wrong) throw fault(422, `"${wrong[0]}" is not valid: seconds from 0 for start, at, fadeIn and fadeOut, and 0 to 1 for volume`);
    const info = await stat(full).catch(() => null);
    if (!info?.isFile()) throw fault(404, `there is no file at ${full}`);
    if (info.size > MOST) throw fault(413, TOO_BIG);
    const file = await take(createReadStream(full), basename(full)), { duration, bpm, firstBeat } = await read(file);
    const music = { file, start: 0, volume: had?.volume ?? 1, fadeOut: had?.fadeOut ?? 0.5, ...(had?.fadeIn && { fadeIn: had.fadeIn }), bpm, firstBeat, ...JSON.parse(JSON.stringify(given)) };
    if (music.start >= duration) throw fault(422, `the score is ${duration.toFixed(1)} s long, so it can’t start at ${music.start} s`);
    return music;
  }

  // Its length, outline and beat. Worked out once, then read from the notes for as long as the file stays the same.
  async function read(file) {
    const path = await songPath(film, file), { size, mtimeMs } = await stat(path), notes = join(folder, `.${file}.json`), id = `${path}/${size}/${mtimeMs}`;
    const old = await readFile(notes, "utf8").then(JSON.parse).catch(() => null);
    if (old?.kept === KEPT && old.size === size && old.mtimeMs === mtimeMs) return old;
    if (!reading.has(id)) reading.set(id, (async () => {
      const ear = listener();
      let odd = Buffer.alloc(0);   // a sample can be cut in two between pieces
      await run("ffmpeg", ["-v", "error", "-nostdin", ...READ, "-i", `file:${path}`, "-map", "0:a:0", "-ac", "1", "-ar", String(RATE), "-f", "f32le", "-"], (piece) => {
        const bytes = Buffer.concat([odd, piece]), whole = bytes.length - bytes.length % 4;
        ear.hear(new Float32Array(Uint8Array.prototype.slice.call(bytes, 0, whole).buffer));
        odd = bytes.subarray(whole);
      }).catch((e) => { throw /isn’t installed/.test(e.message) ? e : new Error(`can’t open "${file}"`); });
      const found = { kept: KEPT, size, mtimeMs, ...ear.end() };
      if (!found.duration) throw new Error(`"${file}" has no sound in it`);
      await put(notes, JSON.stringify(found)).catch(() => {});   // a folder that can't be written to only costs time
      return found;
    })().finally(() => reading.delete(id)));
    return reading.get(id);
  }
  // What is wrong with a song is an answer like any other: the page goes on without it.
  const about = (file) => read(file).catch((e) => ({ problem: e.message, missing: !!e.missing }));

  // Which version of a song there is now, or null. Told at once, while reading a new one can take seconds.
  const written = async (file) => ({ written: await songPath(film, file).then(stat).then((s) => s.mtimeMs, () => null) });

  // The part of a song the shot plays, as the renderer reads it: stereo, 16 bits, SOUND_RATE.
  async function sound(file, start, samples) {
    if (!(start >= 0) || !Number.isInteger(samples) || samples < 1 || samples > LONGEST * SOUND_RATE) throw fault(422, "that part of the score can’t be played");
    const pieces = [];
    await run("ffmpeg", [...soundArgs(await songPath(film, file), start, samples), "-f", "s16le", "-"], (piece) => { pieces.push(piece); });
    return Buffer.concat(pieces);
  }
  return { add, choose, about, written, sound };
}
