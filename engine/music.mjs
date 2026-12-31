// The sound of a film: its song, where its file is, and its clicks. The renderer and the studio both read songs through
// here, so what is heard while editing is what the video gets, save that a video from the studio is brought to LOUD.
import { spawn } from "node:child_process";
import { readFile, realpath, stat, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { addClicks } from "./clicks.js";
import { framesOf, isWithin, scenesOf } from "./scenes.js";

export const SOUND_RATE = 48000;   // samples a second
// Only these kinds of file, and only from the disk: a playlist dressed up as a song can't point ffmpeg somewhere else.
export const READ = ["-protocol_whitelist", "file", "-format_whitelist", "mp3,mov,wav,aiff,flac,ogg"];

export const isSongName = (name) => typeof name === "string" && !/^\.|[/\\\0]/.test(name) && /\.(mp3|m4a|wav|aiff?|flac|ogg)$/i.test(name);

export async function songPath(film, file) {
  if (!isSongName(file)) throw new Error(`"${file}" is not the name of a song`);
  const path = await realpath(join(film, "music", file)).catch(() => null);
  if (!path || !(await stat(path)).isFile()) throw Object.assign(new Error(`the song "${file}" is missing from the video’s music folder`), { missing: true });
  if (!path.startsWith(await realpath(film) + sep)) throw new Error(`the song "${file}" is outside the video’s folder`);
  return path;
}

// Runs ffmpeg or ffprobe to its end. `take` gets its output piece by piece, and ffmpeg waits for it.
export async function run(program, args, take = () => {}) {
  const child = spawn(program, args, { stdio: ["ignore", "pipe", "pipe"] });
  let said = "";
  child.stderr.on("data", (d) => { said = (said + d).slice(-4000); });
  const ended = new Promise((ok, no) => {
    child.on("error", (e) => no(e.code === "ENOENT" ? new Error("this needs ffmpeg, which isn’t installed. Get it with “brew install ffmpeg”") : e));
    child.on("close", (code) => (code ? no(new Error(said.trim().split("\n").at(-1) || `${program} stopped (${code})`)) : ok()));
  });
  ended.catch(() => {});
  try { for await (const piece of child.stdout) await take(piece); } catch (e) { child.kill(); throw e; }
  await ended;
}

// The arguments that make ffmpeg give `samples` samples of a song in stereo from `start` seconds on, silent past its end.
// A mono song is copied to both sides as loud as it is: left to itself, ffmpeg would take 3 dB off.
export const soundArgs = (path, start, samples, filters = []) => ["-v", "error", "-nostdin", ...READ, "-ss", start.toFixed(6), "-i", `file:${path}`, "-map", "0:a:0",
  "-af", [`aresample=${SOUND_RATE}`, "aformat=sample_fmts=fltp:channel_layouts=stereo|mono", "pan=stereo|FL=FL+FC|FR=FR+FC", "asetpts=N/SR/TB", `apad=whole_len=${samples}`, `atrim=end_sample=${samples}`, ...filters].join(",")];

const LOUD = -14, MOST_UP = 20, CEILING = 0.84;   // LUFS; dB a quiet song is raised at most; the highest a peak goes, 1.5 dB under full
// How many dB take this part of a song to LOUD. None for silence, or for less than can be measured.
async function gainFor(path, start, samples) {
  let said = "";
  await run("ffmpeg", [...soundArgs(path, start, samples, ["ebur128=metadata=1", "ametadata=mode=print:key=lavfi.r128.I:file=-"]), "-f", "null", "-"], (d) => { said = (said + d).slice(-2000); });
  const is = Number(said.match(/lavfi\.r128\.I=-?[\d.]+/g)?.at(-1)?.split("=")[1] ?? NaN);
  return is > -69 ? Math.min(MOST_UP, LOUD - is) : 0;
}

// When the clicks that sound are, in seconds of the film: those that were filmed on the page of each scene.
export async function clicksOf(film, shot) {
  const times = [];
  if (!shot.clicks) return times;
  let start = 0;
  for (const scene of scenesOf(shot)) {
    const { plate: { dir, from = 0 }, duration, fps } = scene;
    const { fps: filmed, events } = JSON.parse(await readFile(join(resolve(film, dir), "events.json"), "utf8"));
    for (const { do: what, frame } of events) { const t = frame / filmed - from; if (what === "click" && isWithin(scene, t)) times.push(start + Math.max(0, t)); }
    start += Math.round(fps * duration) / fps;
  }
  return times;
}

// The sound of frames `from` up to `to`, as a WAV file, or false for a film without any: the song, and the clicks over it.
export async function writeSound(film, shot, out, from, to, even = false) {
  const times = await clicksOf(film, shot), sides = [0, 1].map(() => new Float32Array(Math.round(to / shot.fps * SOUND_RATE) - Math.round(from / shot.fps * SOUND_RATE)));
  if (shot.music) await writeSong(film, shot, out, from, to, even);
  if (!times.length) return !!shot.music;
  addClicks(sides, times, shot.clicks, SOUND_RATE, from / shot.fps);
  const wav = shot.music ? await readFile(out) : silence(sides[0].length), data = samplesIn(wav);
  for (let i = 0, at = data; i < sides[0].length && at + 8 <= wav.length; i++) for (const side of sides) { wav.writeFloatLE(Math.min(1, Math.max(-1, wav.readFloatLE(at) + side[i])), at); at += 4; }
  await writeFile(out, wav);
  return true;
}
function samplesIn(wav) {   // where they begin. Other parts may come before them, such as the song's title, which can say anything
  let at = 12;
  while (wav.toString("latin1", at, at + 4) !== "data") at += 8 + wav.readUInt32LE(at + 4) + wav.readUInt32LE(at + 4) % 2;
  return at + 8;
}
function silence(samples) {   // as a WAV file of two sides, in floats
  const wav = Buffer.alloc(44 + samples * 8);
  wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(3, 20); wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(SOUND_RATE, 24); wav.writeUInt32LE(SOUND_RATE * 8, 28); wav.writeUInt16LE(8, 32); wav.writeUInt16LE(32, 34); wav.write("data", 36); wav.writeUInt32LE(samples * 8, 40);
  return wav;
}
// The song at its volume, from where it comes in ("at", seconds
// into the film), faded in, and faded out toward the end of the film. `even` brings it to LOUD first, so volume counts
// from there.
async function writeSong(film, shot, out, from, to, even) {
  const { fps, music } = shot, at = (frame) => Math.round(frame / fps * SOUND_RATE), inSamples = (s = 0) => Math.round(s * SOUND_RATE), samples = at(framesOf(shot));
  const before = Math.min(inSamples(music.at), samples - 1), length = samples - before, fadeIn = Math.min(inSamples(music.fadeIn), length), fade = Math.min(inSamples(music.fadeOut), length);
  const path = await songPath(film, music.file), gain = even ? await gainFor(path, music.start, length) : 0;
  await run("ffmpeg", [...soundArgs(path, music.start, length, [...(gain ? [`volume=${gain.toFixed(2)}dB`] : []), `volume=${music.volume}`,
    ...(fadeIn ? [`afade=t=in:start_sample=0:nb_samples=${fadeIn}`] : []), ...(fade ? [`afade=t=out:start_sample=${length - fade}:nb_samples=${fade}`] : []),
    ...(before ? [`adelay=${before}S:all=1`] : []), ...(even ? [`alimiter=limit=${CEILING}:level=false:latency=true`] : []),
    `atrim=start_sample=${at(from)}:end_sample=${at(to)}`, "asetpts=N/SR/TB"]), "-c:a", "pcm_f32le", "-y", out]);
}
