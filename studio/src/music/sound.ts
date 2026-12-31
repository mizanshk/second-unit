// Plays the song and the clicks along with the picture. While they can be heard they are the clock, and the picture follows.
import { addClicks, clickSound } from "../../../engine/clicks.js";
import type { AnyShot, ClickSound } from "../../../engine/film.js";
import { clickTimes } from "../clicks/times";
import { frameOf, framesOf, getState, momentNow, request, subscribe, type State } from "../store";
import { find } from "./song";

const RATE = 48000, MORE = 30, SOFT = 0.004, HOLD_MS = 100, IDLE_MS = 5000, APART_MS = 60;   // MORE: seconds of the song kept on both sides of the shot; SOFT: seconds, how quickly the volume follows; APART: between two changes
type Voice = "music" | "clicks";
type Clip = { song: string; from: number; sound: Int16Array };   // a stretch of a song, `from` seconds into it: left and right in turn, without volume or fade

let ctx: AudioContext | null = null, clip: Clip | null = null, coming: Promise<void> | null = null;
let idle = 0, soon = 0, keepingUp = false, turn = 0;   // turn: which start or stop this is, so that a late answer to an earlier one is dropped
// What is playing: the moment `at` of the shot is heard at `when` on the sound's own clock.
let run: { voices: { of: Voice; source: AudioBufferSourceNode; gain: GainNode }[]; at: number; when: number } | null = null;
let hold: { at: number; until: number } | null = null, picture: { now: number; at: number } | null = null;   // on the page's clock

const samplesOf = (whole: AnyShot) => Math.round(framesOf(whole) / whole.fps * RATE);
const level = ({ muted, shot }: State, of: Voice) => (muted ? 0 : shot?.[of]?.volume ?? 0);
// Which song there is to hear, or nothing. One written again under its old name is another song.
function songOf({ status, shot, songs }: State) {
  const music = status === "ready" && shot.music, heard = music && songs[music.file];
  return music && !(heard && "problem" in heard) ? `${music.file}/${heard && heard.written}` : "";
}
const clicksOf = (s: State) => (s.status === "ready" && s.shot.clicks ? clickTimes(s) : []);
// Whether the film has a sound at all, also while it is muted.
export const sounds = (s: State): boolean => !!s.shot?.music || clicksOf(s).length > 0;
// All that a new start is needed for: the volume alone follows at once.
function wanted(s: State) {
  const song = songOf(s), clicks = clicksOf(s), { shot } = s;
  return `${song && `${song}/${shot.music!.start}/${shot.music!.at}/${shot.music!.fadeIn}/${shot.music!.fadeOut}`}${clicks.length ? ` ${shot.clicks!.sound} ${clicks.join()}` : ""}${song || clicks.length ? ` ${samplesOf(s.whole)}` : ""}`;
}

// Where in the clip the shot begins, in samples, or -1 when the clip doesn't have all of it.
function placeOf(s: State) {
  const at = clip?.song === songOf(s) ? Math.round((s.shot.music!.start - clip.from) * RATE) : -1;
  return at >= 0 && 2 * (at + samplesOf(s.whole)) <= clip!.sound.length ? at : -1;
}
// The clip holds more than the shot plays, about as far as one drag of the song reaches, so another start is heard at once.
function fetchClip(s: State): Promise<void> {
  const song = songOf(s);
  if (!song || placeOf(s) >= 0) return Promise.resolve();
  if (coming) return coming.then(() => fetchClip(getState()));   // one at a time while it is dragged
  const { file, start } = s.shot.music!, n = samplesOf(s.whole), more = Math.min(n, MORE * RATE), from = Math.max(0, start - more / RATE);
  return coming = request("GET", `music/sound?file=${encodeURIComponent(file)}&start=${from}&samples=${n + 2 * more}`)
    .then(async (r) => { clip = { song, from, sound: new Int16Array(await r.arrayBuffer()) }; })
    .catch(() => find(file))
    .finally(() => { coming = null; });
}

// The shot's part of the clip from where the song comes in, with its fades.
function partOf({ shot, whole }: State, place: number) {
  const n = samplesOf(whole), buffer = ctx!.createBuffer(2, n, RATE), { at = 0, fadeIn = 0, fadeOut } = shot.music!, { sound } = clip!;
  const before = Math.min(Math.round(at * RATE), n - 1), up = Math.min(Math.round(fadeIn * RATE), n - before), down = Math.min(Math.round(fadeOut * RATE), n - before);
  for (const side of [0, 1]) {
    const out = buffer.getChannelData(side);
    for (let i = before; i < n; i++) out[i] = sound[2 * (place + i - before) + side] / 32768;
    for (let i = 0; i < up; i++) out[before + i] *= i / up;
    for (let i = n - down; i < n; i++) out[i] *= (n - i) / down;
  }
  return buffer;
}
function clicksPart(s: State) {
  const buffer = ctx!.createBuffer(1, samplesOf(s.whole), RATE);
  addClicks([buffer.getChannelData(0)], clicksOf(s), { sound: s.shot.clicks!.sound, volume: 1 }, RATE);
  return buffer;
}
// They go round for as long as the shot does, and take the place of what was playing.
function start(parts: [Voice, AudioBuffer][], at: number, when: number) {
  const voices = parts.map(([of, buffer]) => {
    const loud = level(getState(), of), source = new AudioBufferSourceNode(ctx!, { buffer, loop: true }), gain = new GainNode(ctx!, { gain: run ? 0 : loud });
    if (run) gain.gain.setTargetAtTime(loud, when, SOFT);   // it comes in just as the other one goes, so what they have in common is heard unbroken
    source.connect(gain).connect(ctx!.destination);
    source.onended = () => gain.disconnect();
    source.start(when, at % buffer.duration);
    return { of, source, gain };
  });
  hush(when);
  run = { voices, at, when };
}
function hush(when = ctx?.currentTime ?? 0) {
  for (const { source, gain } of run?.voices ?? []) { gain.gain.setTargetAtTime(0, when, SOFT); source.stop(when + 6 * SOFT); }
  run = null;
}

// What the sound's clock says at a moment of the page's clock: the time of what is coming out of the speakers then.
function heardAt(now: number) {
  const { contextTime = 0, performanceTime = 0 } = ctx!.getOutputTimestamp();
  // Right after a rest it still tells of the time before it. Then the plain clock has to do.
  return performance.now() - performanceTime < 250 && performanceTime ? contextTime + (now - performanceTime) / 1000 : ctx!.currentTime - (ctx!.outputLatency || 0) + (now - performance.now()) / 1000;
}

// The browser needs a moment to open the speakers the first time, and only does it for a click or a key.
function open() {
  if (ctx) return;
  ctx = new AudioContext({ sampleRate: RATE });
  rest();
}
// The browser's sound takes a third of a second to start, and the first AudioContext would hold the page up for it. Asking
// for the devices starts it without holding anything up, and needs no click.
function ready() {
  if (!ctx && wanted(getState())) navigator.mediaDevices?.enumerateDevices().catch(() => {});
  fetchClip(getState());
}
const rest = () => { clearTimeout(idle); idle = window.setTimeout(() => { if (!getState().playing) ctx!.suspend(); }, IDLE_MS); };

// From a press of play, or from where the shot is when the song is changed under it.
async function play() {
  const s = getState(), { whole } = s, mine = ++turn;
  clearTimeout(soon);
  if (!wanted(s)) return hush();
  open();
  const n = frameOf(whole, momentNow(s)), from = n >= framesOf(whole) - 1 ? 0 : n / whole.fps;
  // With the sound at hand the picture waits a moment for it, so that its first beat is heard whole.
  hold = !picture && (!songOf(s) || placeOf(s) >= 0) ? { at: from, until: performance.now() + HOLD_MS } : null;
  await Promise.all([fetchClip(s), ctx!.resume()]).catch(() => {});
  const place = songOf(s) ? placeOf(s) : -1;
  if (songOf(s) && place < 0 || mine !== turn) return;
  const parts: [Voice, AudioBuffer][] = [...(place >= 0 ? [["music", partOf(s, place)] as [Voice, AudioBuffer]] : []), ...(clicksOf(s).length ? [["clicks", clicksPart(s)] as [Voice, AudioBuffer]] : [])], now = performance.now(), late = (ctx!.currentTime - heardAt(now)) * 1000;   // how long until something started now is heard
  if (hold && now + late < hold.until) return start(parts, from, ctx!.currentTime);
  hold = null;
  // A song that is playing goes on from where it is. Else the picture is already moving: come in where it will be by the time this can be heard.
  const when = ctx!.currentTime + 0.05;
  start(parts, run ? run.at + when - run.when : picture ? picture.at + (now + late + 50 - picture.now) / 1000 : from, when);
}
// While it plays a change is heard with the hand still on it: one after the other, as quickly as they can be had.
async function keepUp() {
  if (keepingUp) return;
  keepingUp = true;
  for (let had = ""; getState().playing && wanted(getState()) !== had;) {
    had = wanted(getState());
    await play();
    await new Promise((ok) => setTimeout(ok, APART_MS));
  }
  keepingUp = false;
}
function stop() {
  turn++;
  hush();
  hold = picture = null;
  if (ctx) rest();
}

// Called for each frame of playback. `at` is where the picture's own clock has it, in seconds since the shot's start and
// counting on through every loop. Returns where it should be.
export function inTime(now: number, at: number, fps: number): number {
  const gone = run ? heardAt(now) - run.when : -1;
  if (gone >= 0) {
    const apart = run!.at + gone - at;
    // Both clocks jitter a little. Under half a frame it is left alone, so no frame is skipped or shown twice for it.
    if (Math.abs(apart) * fps > 2) at += apart; else if (Math.abs(apart) * fps >= 0.4) at += apart * 0.1;
  } else if (hold && now < hold.until) at = hold.at + 0.5 / fps;
  picture = { now, at };
  return at;
}

export function followSound() {
  for (const name of ["pointerdown", "keydown"]) window.addEventListener(name, () => { if (wanted(getState())) open(); }, true);
  subscribe((s, before) => {
    if (!s.playing && before.playing) stop();
    if (s.playing && !before.playing) find();   // the file may have been written again since
    if (s.playing && (!before.playing || !wanted(s))) return play();
    for (const { of, gain } of run?.voices ?? []) if (level(s, of) !== level(before, of)) gain.gain.cancelScheduledValues(ctx!.currentTime).setTargetAtTime(level(s, of), ctx!.currentTime, SOFT);
    if (wanted(s) === wanted(before)) return;
    if (s.playing) return void keepUp();
    clearTimeout(soon);
    soon = window.setTimeout(ready, 250);   // the hand rests: the sound is made ready for when it is played
  });
}

// One click by itself, for choosing among them. While the film plays they are heard in it.
let heard = 0;
export function hearClick(sound: ClickSound, volume: number) {
  if (getState().playing || getState().muted) return;
  open(); clearTimeout(idle);
  const click = clickSound(sound, RATE, heard++), buffer = ctx!.createBuffer(1, click.length, RATE), source = new AudioBufferSourceNode(ctx!, { buffer });
  buffer.getChannelData(0).set(click);
  source.connect(new GainNode(ctx!, { gain: volume })).connect(ctx!.destination);
  ctx!.resume().then(() => source.start()); rest();
}
