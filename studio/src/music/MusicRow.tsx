// The Music row of the timeline. Empty, it asks for a song. With one, it shows the part of it the shot plays.
import { useLayoutEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { AnyShot, Music } from "../../../engine/film.js";
import { scenesOf } from "../../../engine/scenes.js";
import { useTheme } from "../appearance";
import { follow } from "../drag";
import { seconds } from "../format";
import { NoteIcon, TrashIcon } from "../icons";
import { beginGesture, edit, getState, seekFrame, settle, startOf, useStore, type Song } from "../store";
import { plotLeft, useSpan } from "../timeline/view";
import { Flat } from "./Flat";
import { addSong, beatNear, KINDS, light, removeSong } from "./song";
import { Button } from "../ui/Button";
import "./music.css";

const HEIGHT = 46, BAR = 2.5, GAP = 1.5, SNAP = 5;   // px; the gutters show the song going on before and after the shot
const LEAST = 0.1;   // seconds of the song that always stay in the shot

export function MusicRow({ width, length }: { width: number; length: number }) {   // length: seconds of the film
  const music = useStore((s) => s.shot.music), heard = useStore((s) => s.shot.music && s.songs[s.shot.music.file]);
  const adding = useStore((s) => s.adding), dropping = useStore((s) => s.dropping);
  const input = useRef<HTMLInputElement>(null), [held, setHeld] = useState(false);
  const chosen = (e: ChangeEvent<HTMLInputElement>) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) addSong(file); };
  const keep = (e: PointerEvent) => e.stopPropagation();   // or it would move the playhead
  const say = (text: string) => <p className="song-says" role="status"><NoteIcon /><span>{text}</span></p>;
  const ask = (text: ReactNode, choose = "choose a file") => <button className="song-says" data-empty={!music} onPointerDown={keep} onClick={() => input.current!.click()}><NoteIcon /><span>{text}</span><u>{choose}</u></button>;

  let row: ReactNode;
  if (dropping) row = say(music ? "Drop to replace score" : "Drop to add score");
  else if (adding) row = say(`Adding ${adding}…`);
  else if (!music) row = ask("Drop a score here or");
  else if (!heard) row = say(`Reading ${music.file}…`);
  else if ("problem" in heard) row = heard.missing ? ask(<>{music.file} is missing<i> from the video’s music folder</i>. Put it back or</>) : ask(heard.problem, "Choose a file");
  else row = <Wave music={music} song={heard} width={width} length={length} held={held} hold={setHeld} />;
  return (
    <div className="track music-row" data-dropping={dropping}>
      {(dropping || (!music && !adding)) && <Flat rises={dropping} />}
      {row}
      {music && heard && !dropping && !adding && <div className="song-over"><div className="song-own">
        {!("problem" in heard) && <span className="song-chip">{held ? `Starts at ${seconds(music.start)}` : music.file.replace(/\.\w+$/, "")}</span>}
        {!held && <Button kind="icon" className="remove-song" aria-label="Remove the score" data-tip="Remove score" onPointerDown={keep} onClick={removeSong}><TrashIcon /></Button>}
      </div></div>}
      <input ref={input} type="file" accept={KINDS.join()} hidden onChange={chosen} />
    </div>
  );
}

// The start at which a beat falls on a key, if one is that close to `start` already. All of these together take at most
// half of the way from one beat to the next, so there is always room between them.
function settled(whole: AnyShot, start: number, reach: number) {
  const near = scenesOf(whole).flatMap(({ keys }, i) => keys.map((k) => startOf(whole, i) + k.t)).flatMap((t) => {
    const beat = beatNear({ ...whole, music: { ...whole.music!, start } }, t), to = beat === null ? -1 : Number((beat - t + (whole.music!.at ?? 0)).toFixed(5));
    return to < 0 ? [] : [{ start: to, beat: beat! }];
  }).sort((a, b) => Math.abs(a.start - start) - Math.abs(b.start - start));
  if (!near.length) return null;
  const every = 60 / whole.music!.bpm!, places = new Set(near.map((n) => Math.round(n.start % every * whole.fps))).size;   // keys on the same part of a beat share one
  return Math.abs(near[0].start - start) <= Math.min(reach, every / 4 / places) ? near[0] : null;
}

function Wave({ music, song, width, length: duration, held, hold }: { music: Music; song: Song; width: number; length: number; held: boolean; hold: (held: boolean) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), [from, to] = useSpan(width), beat = useStore((s) => s.beat), theme = useTheme();
  useLayoutEffect(() => { if (width) draw(canvas.current!, music, song, duration, width, from, to); }, [music, song, width, duration, from, to, theme]);

  const latest = Math.max(0, song.duration - LEAST), within = (start: number) => Math.min(latest, Math.max(0, start));
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();   // or it would move the playhead
    const { clientX } = e, from = music.start;
    follow(e, {
      path: ["music", "start"],
      move: (e) => {
        const start = within(from - (e.clientX - clientX) / width * duration), close = e.altKey ? null : settled(getState().whole, start, SNAP / width * duration);
        edit(["music", "start"], close ? close.start : Number(start.toFixed(4)));
        light(close && close.beat); hold(true);
      },
      end: () => { light(null); hold(false); },
      click: (e) => seekFrame(Math.round((e.clientX - plotLeft()) / width * duration * getState().shot.fps)),   // as it does everywhere else
    });
  };
  const keyDown = (e: KeyboardEvent) => {
    const by = { ArrowRight: -1, ArrowLeft: 1 }[e.key], { shot, pick } = getState();
    if (!by || e.metaKey || e.ctrlKey || e.altKey || pick) return;
    e.preventDefault(); e.stopPropagation();
    beginGesture("held", ["music", "start"]);   // a held key is one step to undo
    edit(["music", "start"], Number(within(shot.music!.start + by * (e.shiftKey ? 10 : 1) / shot.fps).toFixed(4)));
  };
  return (
    <div className="wave" data-held={held} role="slider" tabIndex={0} aria-label="Where the score starts" aria-valuemin={0} aria-valuemax={latest} aria-valuenow={music.start} aria-valuetext={`${seconds(music.start)} into the score`}
      onPointerDown={down} onKeyDown={keyDown} onBlur={settle}>
      <canvas ref={canvas} aria-hidden="true" />
      {beat !== null && <i className="beat-lit" style={{ left: `${(beat - music.start + (music.at ?? 0)) / duration * 100}%` }} />}
    </div>
  );
}

// The outline is as tall as it is loud in the shot, so the volume and the fade out can be seen.
function draw(canvas: HTMLCanvasElement, { start, volume, fadeOut, fadeIn, at: enters = 0 }: Music, song: Song, duration: number, width: number, from: number, to: number) {   // from, to: the px of the film to draw
  const dpr = devicePixelRatio, c = canvas.getContext("2d")!, second = width / duration, each = (BAR + GAP) / second;
  const zero = start - enters, first = zero + from / second, last = zero + to / second;   // zero: where in the song the film begins
  canvas.width = Math.round((to - from) * dpr); canvas.height = HEIGHT * dpr;
  canvas.style.width = `${to - from}px`; canvas.style.marginLeft = `${from}px`;
  c.scale(dpr, dpr);
  // Bars belong to the song, not to the screen, so they keep their shape while it is dragged.
  const ink = getComputedStyle(canvas).getPropertyValue("--ink");
  for (let n = Math.max(0, Math.floor(first / each)); n * each < Math.min(song.duration, last); n++) {
    const at = n * each - zero, inside = at > enters - each / 2 && at < duration - each / 2, a = Math.floor(n * each * song.rate), b = Math.max(a + 1, Math.floor((n + 1) * each * song.rate));
    let peak = 0;
    for (let i = a; i < b && i < song.peaks.length; i++) peak = Math.max(peak, song.peaks[i]);
    let gain = volume;
    if (inside && fadeOut) gain *= Math.min(1, Math.max(0, duration - at) / Math.min(fadeOut, duration - enters));
    if (inside && fadeIn) gain *= Math.min(1, Math.max(0, at - enters) / Math.min(fadeIn, duration - enters));
    const tall = Math.max(BAR, peak / 255 * gain * 32);
    c.fillStyle = `rgb(${ink} / ${inside ? 0.64 : 0.2})`;
    c.beginPath(); c.roundRect(at * second - from, (HEIGHT - tall) / 2, BAR, tall, BAR / 2); c.fill();
  }
}
