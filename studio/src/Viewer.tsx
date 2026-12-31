import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Point } from "../../engine/film.js";
import { tag, tagAt } from "../../engine/tag.js";
import { DropHere } from "./background/Background";
import { ClickHere } from "./clicks/CursorLane";
import { Grip } from "./clicks/Grip";
import { Compare } from "./Compare";
import { closer, follow } from "./drag";
import { climb, elementAt, elements, outlineOf, refAt } from "./elements";
import { frameName, timecode } from "./format";
import { isLearned, press, scroll, spotOf } from "./hands";
import { LoopIcon, NextKeyIcon, PauseIcon, PlayIcon, PrevKeyIcon, Ring, ToEndIcon, ToStartIcon } from "./icons";
import { MuteButton } from "./music/MusicPanel";
import { Named } from "./Named";
import { ForAgent, NoteButton, NoteLayer } from "./notes/Notes";
import { isNoting } from "./notes/noting";
import { Called, Name, pathOf, Picking } from "./Picking";
import { isSetOpen, lensWidth, showSet, useSetOpen } from "./set/open";
import { SetView } from "./set/SetView";
import { useSettings } from "./settings";
import { film, openFilm, resize, revive } from "./stage";
import { edit, FILES, frameOf, framesOf, getState, isDragging, momentNow, seekFrame, set, startNow, stepKey, togglePlay, useStore } from "./store";
import { Keycap } from "./Tooltip";
import { Choice } from "./ui/Choice";
import { Button } from "./ui/Button";

const WIDE: Point = [16, 9];

export function Viewer() {
  const area = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), pointer = useRef<Point | null>(null);
  const status = useStore((s) => s.status), pick = useStore((s) => s.pick), surface = useStore((s) => s.surface), ready = status === "ready";
  const [learned] = useState(isLearned), [sw, sh] = useStore((s) => s.shot?.size ?? WIDE), small = useSetOpen();   // out on the set, the picture through the lens steps into a corner

  useLayoutEffect(() => {
    const el = area.current!;
    const fit = (among = false) => {
      const width = lensWidth(el.clientWidth, el.clientHeight, sw / sh), height = Math.round(width * sh / sw);
      // Sized here, not by React, so the new size and its picture land in the same frame.
      stage.current!.style.width = `${width}px`; stage.current!.style.height = `${height}px`;
      resize(width, height, among);
    };
    const watch = new ResizeObserver(() => fit(true));
    watch.observe(el);
    fit();
    return () => watch.disconnect();
  }, [sw, sh, small]);
  useEffect(() => { if (status === "loading") openFilm(canvas.current!); else if (surface) revive(canvas.current!); }, [status, surface]);
  useEffect(() => {
    const el = stage.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (getState().status !== "ready" || isDragging()) return;
      if (isSetOpen()) { if (e.ctrlKey || e.metaKey) closer(e); } else if (getState().pick || isNoting()) climb(e); else scroll(e);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const hint = pick ? <p className="hint" role="status"><span>{pick === "at" ? "Click where to point the camera" : "Click what to focus on"}</span><Keycap>Esc</Keycap></p> : null;
  return (
    <section className="viewer panel" aria-label="Viewer">
      <div className="screen" ref={area}>
        <div className="stage" ref={stage} data-pick={pick ?? undefined} data-ready={ready} data-small={small || undefined} data-tip={small ? "Back to camera" : undefined} data-keys={small ? "V" : undefined} onPointerDown={(e) => { if (ready && !small && !pick) press(e); }} onPointerMove={(e) => { if (film) pointer.current = spotOf(e); }} onPointerLeave={() => { pointer.current = null; }} onClick={() => { if (small) showSet(false); }}>
          <canvas key={surface} ref={canvas} role="img" aria-label="The video at the playhead" />
          {!small && <Soft />}
          {ready && !small && <Tag />}
          {ready && !small && (pick ? <Picking key={pick} pick={pick} pointer={pointer.current} /> : <><Named /><Markers /><Grip /><ClickHere /><NoteLayer pointer={pointer.current} /></>)}
          {ready && !small && hint}
        </div>
        {ready && <SetView>{small && hint}</SetView>}
        {ready && <Compare />}
        <DropHere />
      </div>
      {!learned && <p className="hands-line">Drag to move<span>, Option-drag to orbit</span>, pinch to zoom</p>}
      <div className="transport">{ready && <Transport />}</div>
    </section>
  );
}

// While the film is read, its last picture stands in for it, out of focus. When the film is there it comes into focus, and
// this one goes. It holds nothing up: by then the film can be used already. The same when the browser stops drawing it for a while.
function Soft() {
  const there = useStore((s) => s.status === "ready" && !s.lost), seen = useStore((s) => s.soft ?? (s.data?.seen && `${FILES}${s.data.seen}`)), [over, setOver] = useState(false);
  useEffect(() => { if (!there) return setOver(false); const t = setTimeout(() => setOver(true), 400); return () => clearTimeout(t); }, [there]);
  return (there && over) || !seen ? null : <span className="soft" data-over={there} aria-hidden="true"><img src={seen} alt="" /></span>;
}

// The tag a rendered video ends with, where it will be, so nobody is surprised by it.
function Tag() {
  const { tag: on } = useSettings(), canvas = useRef<HTMLCanvasElement>(null), [w, h] = useStore((s) => s.view), shown = useStore((s) => tagAt(frameOf(s.whole, momentNow(s)), framesOf(s.whole), s.shot.fps)), there = on && shown > 0;
  useLayoutEffect(() => {
    if (!there) return;
    const el = canvas.current!;
    el.width = Math.round(w * devicePixelRatio); el.height = Math.round(h * devicePixelRatio);
    tag(el.getContext("2d")!, 1);
  }, [there, w, h]);
  return there ? <canvas ref={canvas} className="overlay made-with" style={{ opacity: shown }} role="img" aria-label="Made with Second Unit" /> : null;
}

// What the camera aims at and what is in focus, as they are at the playhead. The focus can be dragged, except where it lies
// on the aim: there a drag moves the picture, as it does all around.
function Markers() {
  const now = useStore((s) => (s.playing ? 0 : momentNow(s))), [w, h] = useStore((s) => s.view), shown = useStore((s) => s.markers && !s.playing && !s.trying);
  const [held, setHeld] = useState<{ at: Point; over: number | null } | null>(null);
  useStore((s) => s.shot);   // the camera moves with it
  if (!shown) return null;
  const pose = film!.stateAt(now), aim = film!.project(pose.at, now), focus = held ? held.at : film!.project(pose.focus, now);
  const onAim = !held && aim && focus && Math.hypot(aim[0] - focus[0], aim[1] - focus[1]) < 8;
  const over = held && held.over !== null ? elements()[held.over] : null, shape = over ? outlineOf(over) : [];
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0 || e.altKey) return;   // with Option the picture turns
    e.stopPropagation();   // or it would move the picture
    follow(e, {
      move: (e) => {
        const at = spotOf(e), page = film!.unproject(at, momentNow(getState()));
        if (page) edit(["key", "focus"], refAt(page));
        setHeld({ at, over: page && elementAt(page) });
      },
      end: () => setHeld(null),
    });
  };
  return (
    <div className="overlay" aria-hidden="true" data-pick="focus">
      {over && <svg width={w} height={h}><path className="outline over" d={pathOf(shape)} /></svg>}
      {over && shape.length > 0 && <Name of={shape}><Called of={over} /></Name>}
      {aim && <span className="marker aim" style={{ transform: `translate(${aim[0]}px, ${aim[1]}px)` }} />}
      {focus && <span className="marker focus" data-held={!!held} data-on-aim={onAim} style={{ transform: `translate(${focus[0]}px, ${focus[1]}px)` }} onPointerDown={down} />}
    </div>
  );
}

function Transport() {
  const playing = useStore((s) => s.playing), loop = useStore((s) => s.loop);
  return (
    <>
      <Button kind="icon" className="jump" onClick={() => seekFrame(0)} aria-label="Skip to start" data-tip="Skip to start" data-keys="Home"><ToStartIcon /></Button>
      <Button kind="icon" onClick={() => stepKey(-1)} aria-label="Previous keyframe" data-tip="Previous keyframe" data-keys="["><PrevKeyIcon /></Button>
      <Button kind="icon" onClick={togglePlay} aria-label={playing ? "Pause" : "Play"} data-tip={playing ? "Pause" : "Play"} data-keys="Space">{playing ? <PauseIcon /> : <PlayIcon />}</Button>
      <Button kind="icon" onClick={() => stepKey(1)} aria-label="Next keyframe" data-tip="Next keyframe" data-keys="]"><NextKeyIcon /></Button>
      <Button kind="icon" className="jump" onClick={() => seekFrame(framesOf(getState().whole) - 1)} aria-label="Skip to end" data-tip="Skip to end" data-keys="End"><ToEndIcon /></Button>
      <Button kind="icon" lit={loop} onClick={() => set({ loop: !loop })} aria-pressed={loop} aria-label="Loop" data-tip="Loop" data-keys="L"><LoopIcon /></Button>
      <MuteButton />
      <Clock />
      <Progress />
      <ForAgent />
      <NoteButton />
      <ViewSwitch />
    </>
  );
}

function ViewSwitch() {
  const open = useSetOpen();
  return <Choice name="View" options={[[false, "Camera", "Camera"], [true, "3D", "3D"]]} now={open} pick={showSet} shortcut="V" />;
}

function Clock() {
  const time = useStore((s) => startNow(s) + s.time), frame = useStore((s) => frameOf(s.whole, momentNow(s))), frames = useStore((s) => framesOf(s.whole));
  return <><span className="timecode">{timecode(time)}</span><span className="frame">{frameName(frame, frames)} / {frames}</span></>;
}

function Progress() {
  const samples = useStore((s) => s.samples), total = useStore((s) => s.shot.lens.samples), playing = useStore((s) => s.playing);
  return <span className="progress" data-playing={playing} data-tip={samples < total && !playing ? "Sharpening" : undefined}><Ring value={Math.min(1, samples / total)} /></span>;
}
