import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import type { AnyShot, Key, Shot } from "../../engine/film.js";
import { scenesOf } from "../../engine/scenes.js";
import { hasCursor } from "./clicks/cursor";
import { CursorLane } from "./clicks/CursorLane";
import { follow } from "./drag";
import { seconds, timecode } from "./format";
import { MusicRow } from "./music/MusicRow";
import { beatNear, light } from "./music/song";
import { NoteDots } from "./notes/Notes";
import { pressTime } from "./notes/noting";
import { AddScene } from "./scenes/AddScene";
import { Coming } from "./scenes/Coming";
import { Scenes } from "./scenes/Scenes";
import { Stills } from "./scenes/Stills";
import { addKey, frameOf, framesOf, getState, goToKey, idOf, keyNow, lengthOf, momentNow, moveKey, seekFrame, set, startNow, startOf, useStore } from "./store";
import { TimelineHead } from "./timeline/Head";
import { carry, Reorder } from "./timeline/Reorder";
import { Trim } from "./timeline/Trim";
import { catchAt, handAt, letGo, near, settleView, takeAlong, useSpan, useView, watch, widthOf } from "./timeline/view";

const CURSOR = `cursor ${location.pathname}`, had = localStorage.getItem(CURSOR) !== null;   // whether this film had a cursor the last time: until it is here, their row keeps its place

export function Timeline() {
  const ready = useStore((s) => s.status === "ready"), unknown = useStore((s) => s.status === "starting"), has = useStore(hasCursor), cursor = unknown ? had : has;
  useEffect(() => { if (ready) has ? localStorage.setItem(CURSOR, "") : localStorage.removeItem(CURSOR); }, [ready, has]);
  return (
    <section className="timeline panel" aria-label="Timeline">
      <TimelineHead />
      <div className="lanes">
        <div className="lane-names"><span>Scenes</span>{cursor && <span className="thin">Cursor</span>}<span>Score</span></div>
        {ready ? <Plot /> : <div className="plot-area"><div className="plot"><div className="track" />{cursor && <div className="track clicks" />}<div className="track music-row" /></div></div>}
      </div>
    </section>
  );
}

const SNAP = 4;   // px: how close the playhead comes before it goes to a key
const OTHER = ".trim, .playhead-chip, .add-here, .scene-options, .note-dot, .click, .remove-song, .song-says";   // these do something else when they are pressed

// The keys of a scene, with where they are drawn: `spot` for the style, `x` in px.
export type Lane = { id: number; scene: number; name: string; keys: Key[]; from: number; to: number; spot: (t: number) => string; x: (t: number) => number };   // id: stays with the scene wherever it goes; from, to: seconds of the film
let count = 0;
function useLanes(whole: AnyShot, width: number): Lane[] {
  const were = useRef<{ id: number; keys: Set<number> }[]>([]);
  return useMemo(() => {
    const all = scenesOf(whole), length = lengthOf(whole), taken = new Set<number>();
    // It is the same scene while one of its keys is, also one that a cut has put aside.
    were.current = all.map(({ keys, cut = [] }) => { const its = [...keys, ...cut].map(idOf), id = were.current.find((s) => !taken.has(s.id) && its.some((k) => s.keys.has(k)))?.id ?? ++count; taken.add(id); return { id, keys: new Set(its) }; });
    return all.map(({ name, keys, duration }, scene) => {
      const from = startOf(whole, scene), to = all.length > 1 ? from + duration : length, share = (t: number) => (from + t) / length;
      return { id: were.current[scene].id, scene, name: name ?? "Scene 1", keys, from, to, spot: (t) => `${share(t) * 100}%`, x: (t) => share(t) * width };
    });
  }, [whole, width]);
}

function Plot() {
  const live = useStore((s) => s.whole), trimming = useView((v) => v.trimming), whole = trimming?.whole ?? live, { fps } = whole, duration = lengthOf(whole);
  const area = useRef<HTMLDivElement>(null), plot = useRef<HTMLDivElement>(null), scale = useView((v) => v.scale), wide = useView((v) => v.wide), seen = useView((v) => v.seen), room = useView((v) => v.room), slot = useView((v) => v.slot), spare = useView((v) => v.spare), after = Math.max(room[1], spare) + slot, width = widthOf({ scale, wide }, duration);
  const [scrubbing, setScrubbing] = useState(false), [naming, setNaming] = useState<number | null>(null)/* the id of a scene */, scene = useStore((s) => s.scene);
  const lanes = useLanes(whole, width);
  useLayoutEffect(() => watch(area.current!), []);
  useLayoutEffect(settleView);

  // Where a press puts the playhead. The two keys at a cut share their time: it is the one on the side the pointer is on.
  const landing = (x: number, free: boolean) => {
    const key = lanes.flatMap((l) => l.keys.map((k, i) => ({ i, scene: l.scene, t: l.from + k.t, off: (l.from + k.t) / duration * width - x }))).reduce((a, b) => (Math.abs(b.off) - Math.abs(a.off) < (b.off > 0 ? -1e-6 : 1e-6) ? b : a));
    const caught = free ? null : Math.abs(key.off) <= SNAP ? key.t : near(x / width * duration, { reach: SNAP, keys: false });
    return { key, caught, frame: Math.round((caught ?? x / width * duration) * fps) };
  };
  // A thin line shows that place under the mouse before the press. What is pressed for something else has none, nor has the room after the film.
  const lead = useRef<HTMLElement>(null), mouse = useRef<{ clientX: number; altKey: boolean; on: Element } | null>(null);
  const point = () => {
    const at = mouse.current, x = at && width ? handAt(at) : -Infinity, shown = !!at && x >= -SNAP && x <= width + SNAP && !at.on.closest(OTHER);
    lead.current!.hidden = !shown;
    if (shown) lead.current!.style.left = at.on.closest<HTMLElement>(".key")?.style.left ?? `${Math.min(Math.max(landing(x, at.altKey).frame, 0), framesOf(whole) - 1) / fps / duration * 100}%`;
  };
  const hover = (e: PointerEvent<HTMLDivElement> | null) => { mouse.current = e && e.pointerType === "mouse" && !e.buttons && inside(e) ? { clientX: e.clientX, altKey: e.altKey, on: e.target as Element } : null; point(); };
  useLayoutEffect(point);   // the film can change its size under the mouse

  // The playhead goes where the ruler is pressed. Held by its label it follows from where it was taken hold of.
  const were = useRef<ReturnType<typeof momentNow>[]>([]);   // where the playhead was before each of the last two presses
  const inside = (e: MouseEvent) => e.currentTarget.contains(e.target as Element);   // a press in a panel opened from here arrives here too
  const press = (e: PointerEvent<HTMLDivElement>) => { if (e.button === 0 && inside(e)) were.current = [...were.current.slice(-1), momentNow(getState())]; };   // also one that something in here keeps for itself
  const down = (e: PointerEvent<HTMLDivElement>) => {
    hover(null);
    if (e.button !== 0 || !inside(e) || pressTime(e, plot.current!)) return;
    const chip = (e.target as Element).closest(".playhead-chip")?.getBoundingClientRect(), held = chip ? e.clientX - (chip.left + chip.width / 2) : 0;
    const go = (e: { clientX: number; altKey: boolean }, by = held) => {
      const { key, caught, frame } = landing(handAt(e) - by, e.altKey);
      if (caught === key.t) goToKey(key.i, key.scene); else seekFrame(frame);
    };
    const block = chip ? null : (e.target as Element).closest<HTMLElement>(".scene");
    if (!chip) go(e);
    if (block && lanes.length > 1) return carry(e, Number(block.dataset.scene), lanes, width);   // several scenes: the row is for moving them, and the ruler for the playhead
    setScrubbing(true);
    const move = (e: globalThis.PointerEvent) => { go(e); takeAlong(e, () => move(e)); }, end = () => { letGo(); setScrubbing(false); };
    follow(e, { slop: 1, edits: false, move, end, click: (e) => { go(e, 0); end(); } });
  };
  const addHere = (e: MouseEvent) => {
    if (!inside(e) || (e.target as Element).closest(".scene-options")) return;
    const lane = plot.current!.querySelector(".keys")!.getBoundingClientRect(), name = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(".scene-name");
    if (name) { set(were.current[0]); return setNaming(lanes[Number(name.dataset.scene)].id); }   // the presses were meant for the name
    if ((e.target as Element).closest(".key") || e.clientY < lane.top || e.clientY > lane.bottom || e.clientX < lane.left || e.clientX > lane.right) return;
    addKey((e.clientX - lane.left) / lane.width * duration + 0.5 / fps - startNow(getState()));   // the first press has brought that scene on screen
  };
  return (
    <div className="plot-area" ref={area} data-scrubbing={scrubbing} data-trimming={!!trimming} onPointerDownCapture={press} onPointerDown={down} onPointerMove={hover} onPointerLeave={() => hover(null)} onScroll={point} onDoubleClick={addHere}>
      <div className="plot" ref={plot} style={{ width: scale === null ? undefined : width, marginInline: `${room[0]}px ${after}px`, "--seen": `${seen}px`, "--slot": `${slot}px` } as CSSProperties}>
        <Ruler width={width} after={after} fps={fps} duration={duration} />
        <div className="track" />
        <Stills lanes={lanes} length={duration} width={width} />
        <Scenes lanes={lanes} length={duration} width={width} naming={naming} setNaming={setNaming} />
        <CursorLane lanes={lanes} length={duration} width={width} />
        <MusicRow width={width} length={duration} />
        <i className="lead" ref={lead} hidden />
        <Playhead />
        <NoteDots width={width} />
        {width > 0 && <Trim lane={lanes[Math.min(scene, lanes.length - 1)]} last={scene >= lanes.length - 1} width={width} />}
        {lanes.map((lane) => <Keys key={lane.scene} lane={lane} lanes={lanes} shot={scenesOf(whole)[lane.scene]} width={width} duration={duration} held={!!trimming} />)}
        <Reorder lanes={lanes} width={width} />
        <Line length={duration} />
        <Coming />
        <AddScene />
      </div>
    </div>
  );
}

// held: an end is being pulled, and the keys drawn here are those of the film before.
function Keys({ lane, lanes, shot, width, duration, held }: { lane: Lane; lanes: Lane[]; shot: Shot; width: number; duration: number; held: boolean }) {
  const { scene, keys, from: start } = lane, { fps } = shot, shown = useStore((s) => s.scene === scene), on = useStore((s) => (s.scene === scene && !held ? keyNow(s) : -1));
  // A key is held by where it was grabbed. It lands on whole frames, and close to them on a cut, on where the playhead was,
  // on a beat or, in a film without beats, on a whole tenth of a second.
  const grab = (e: PointerEvent, i: number) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const at = handAt(e), from = keys[i].t, was = startNow(getState()) + getState().time;
    const move = (e: globalThis.PointerEvent) => {
      const { whole, shot: { music } } = getState(), t = start + from + (handAt(e) - at) / width * duration, tenth = Math.round(t * 10) / 10;
      const caught = e.altKey ? null : near(t, { reach: 6, keys: false, also: [was], not: (p) => Math.abs(p - start - from) * fps < 0.5 }), close = !e.altKey && caught === null && !music?.bpm && Math.abs(tenth - t) / duration * width <= 5;
      const frame = Math.round(((caught ?? (close ? tenth : t)) - start) * fps);
      moveKey(i, frame);
      const there = caught !== null && Math.round(getState().shot.keys[i].t * fps) === frame, beat = there && music ? beatNear(whole, caught) : null;   // a neighbour can keep it from getting there
      light(beat !== null && Math.abs(beat - music!.start + (music!.at ?? 0) - caught!) < 1e-6 ? beat : null);
      catchAt(there ? caught : null);
      takeAlong(e, () => move(e));
    };
    follow(e, { start: () => { set({ scene, time: from }); }, move, end: () => { light(null); letGo(); } });
  };
  // Keys close together share the space between them, so a press takes the nearest one. Two at a cut look like one: its left
  // half is the last key of the scene before, its right half the first of the next.
  const reach = (i: number, by: 1 | -1) => {
    const next = keys[i + by] ? lane.x(keys[i + by].t) : lanes[scene + by] ? lanes[scene + by].x(lanes[scene + by].keys.at(by > 0 ? 0 : -1)!.t) : Infinity;
    const x = lane.x(keys[i].t);
    return Math.min(20, Math.abs(next - x) / 2, Math.max(12, (by > 0 ? width - x : x) - 4));   // not over the handle at an end of the film
  };
  // On an end of the film a key leaves the handle there free above and below its mark.
  const end = (i: number) => { const x = lane.x(keys[i].t); return x < 9 ? "start" : x > width - 9 ? "end" : undefined; };
  return (
    <div className="keys" data-scene={scene} data-on={shown}>
      {keys.map((k, i) => {
        const name = `Keyframe at ${seconds(start + k.t)}`;
        return (
          <button key={idOf(k)} className="key" data-end={end(i)} style={{ left: lane.spot(k.t), "--before": `${reach(i, -1)}px`, "--after": `${reach(i, 1)}px` } as CSSProperties} aria-pressed={i === on} aria-label={name} data-tip={name}
            onPointerDown={(e) => grab(e, i)} onClick={() => goToKey(i, scene)}><i /></button>
        );
      })}
    </div>
  );
}

function Playhead() {
  const time = useStore((s) => startNow(s) + s.time), whole = useStore((s) => s.whole), frame = useStore((s) => frameOf(s.whole, momentNow(s)));
  return (
    <div className="playhead" style={{ left: `${time / lengthOf(whole) * 100}%` }} role="slider" tabIndex={0} aria-label="Playhead" aria-valuemin={0} aria-valuemax={framesOf(whole) - 1} aria-valuenow={frame} aria-valuetext={seconds(time)}>
      <span className="playhead-chip">{timecode(time)}</span>
    </div>
  );
}

// A thin line where something has just caught.
function Line({ length }: { length: number }) {
  const line = useView((v) => v.line);
  return line === null ? null : <i className="snap-line" style={{ left: `${line / length * 100}%` }} />;
}

// It goes on over the room after the film, where the film can be pulled longer.
function Ruler({ width, after, fps, duration }: { width: number; after: number; fps: number; duration: number }) {
  const [from, to] = useSpan(width + after);
  if (!width) return <div className="ruler" />;
  const second = width / duration, base = Math.round(from), x = (t: number) => (Math.round(t / duration * width) - base + 0.5).toFixed(1);
  const ticks = (every: number, high: number) => { let d = ""; for (let n = Math.max(0, Math.ceil(from / second / every)); n * every <= to / second; n++) d += `M${x(n * every)} ${high}V28`; return d; };
  const [apart, between] = [[0.1, 1 / fps], [0.2, 0.1], [0.5, 0.1], [1, 0.5], [2, 1], [5, 1], [10, 5], [30, 10]].find(([s]) => s * second >= 180) ?? [60, 30];   // few numbers, 180 px apart at least: every 5 s with 20 s in view, single frames only from close by
  const first = Math.max(0, Math.floor(from / second / apart)), numbers = Array.from({ length: Math.max(0, Math.floor((to - 28) / second / apart) - first + 1) }, (_, n) => Number(((first + n) * apart).toFixed(1)));
  return (
    <div className="ruler" aria-hidden="true">
      <svg width={Math.max(0, Math.ceil(to - base) + 1)} height="28" style={{ left: base }}>
        <path d={ticks(between, 22)} stroke="rgb(var(--ink) / 0.18)" />
        <path d={ticks(apart, 16)} stroke="rgb(var(--ink) / 0.4)" />
      </svg>
      {numbers.map((s) => <span key={s} data-past={s > duration || undefined} style={{ left: `${s / duration * 100}%` }}>{s}s</span>)}
    </div>
  );
}
