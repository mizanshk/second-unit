// The two ends of the scene on screen, to pull at. While one is pulled the row stays as it was: what goes is dimmed, what
// comes is drawn on. The gap closes when the hand lets go.
import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";
import { scenesOf } from "../../../engine/scenes.js";
import { follow } from "../drag";
import { seconds } from "../format";
import { framesOf, getState, lengthOf, nudgeEdge, settle, startNow, trim, trimRoom, useStore } from "../store";
import type { Lane } from "../Timeline";
import { ROOM } from "../scenes/Scenes";
import { beginTrimming, catchAt, endTrimming, handAt, letGo, near, scaleNow, setTrimming, settleOn, takeAlong, useView } from "./view";

const GIVE = 8;   // px: how far past its limit an end comes along
type Edge = "start" | "end";

export function Trim({ lane, last, width }: { lane: Lane; last: boolean; width: number }) {
  const now = useView((v) => v.trimming), length = useStore((s) => lengthOf(now?.whole ?? s.whole)), fps = useStore((s) => s.whole.fps), long = useStore((s) => framesOf(scenesOf(now?.whole ?? s.whole)[lane.scene]));
  const scale = width / length, first = lane.scene === 0, narrow = (lane.to - lane.from) * scale < ROOM, by = (now?.by ?? 0) / fps * scale, called = lane.name ?? "the video";
  const pull = (e: PointerEvent, edge: Edge) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const s = getState(), was = startNow(s) + s.time, base = lane.from + (edge === "end" ? long / fps : 0), grab = handAt(e), room = trimRoom(s, edge), [low, high] = room;
    const move = (e: globalThis.PointerEvent) => {
      const by = (handAt(e) - grab) / scaleNow(), caught = e.altKey ? null : near(base + by, { beats: edge === "end", also: [was], not: (p) => Math.abs(p - base) * fps < 0.5 });
      const wanted = ((caught ?? base + by) - base) * fps, frames = Math.min(Math.max(Math.round(wanted), low), high), over = (wanted - frames) / fps * scaleNow(), past = frames === low && over < 0 || frames === high && over > 0;
      trim(edge, frames);
      setTrimming(frames, past ? over / (1.5 + Math.abs(over) / GIVE) : 0);
      catchAt(past ? null : caught);
      if (!past) takeAlong(e, () => move(e));
    };
    follow(e, { start: () => { beginTrimming(edge, lane.scene, room); }, move, end: () => { letGo(); endTrimming(); requestAnimationFrame(settleOn); } });
  };
  const keyDown = (e: KeyboardEvent, edge: Edge) => {
    const way = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!way || e.metaKey || e.ctrlKey || e.altKey || getState().pick) return;
    e.preventDefault(); e.stopPropagation();
    nudgeEdge(edge, way * (e.shiftKey ? 10 : 1));
  };
  const at = (edge: Edge) => (edge === "start" ? lane.from : lane.from + long / fps) * scale + (now?.edge === edge ? by + now.give : 0);
  const handle = (edge: Edge) => {
    const out = edge === "start" ? first : last, words = edge === "start" ? "Trim start" : "Trim end";
    return (
      <div key={edge} className="trim" data-edge={edge} data-place={out ? "beside" : narrow ? "outside" : "inside"} data-held={now?.edge === edge || undefined} style={{ left: at(edge) }} role="slider" tabIndex={0}
        aria-label={`${edge === "start" ? "Start" : "End"} of ${called}`} aria-valuemin={0} aria-valuemax={long} aria-valuenow={long} aria-valuetext={`${seconds(long / fps)} long`} data-tip={now ? undefined : words}
        onPointerDown={(e) => pull(e, edge)} onKeyDown={(e) => keyDown(e, edge)} onBlur={settle}><i /></div>
    );
  };
  // From where the end was to where it is now.
  const changed = (): CSSProperties | null => {
    if (!now || !now.by) return null;
    const { edge } = now, start = edge === "start", base = (start ? lane.from : lane.from + long / fps) * scale, goes = start === now.by > 0;
    const was = base, is = base + by, from = Math.min(was, is), to = goes === (start ? is > was : is < was) ? Math.max(was, is) : from;
    return { left: from, width: to - from };
  };
  const mark = changed(), left = now && (now.edge === "start" ? long - now.by : long + now.by) / fps;
  return (
    <div className="trims">
      {mark && <i className="trim-part" data-goes={(now!.edge === "start") === (now!.by > 0)} style={mark} />}
      {handle("start")}{handle("end")}
      {now && <span className="trim-long" data-edge={now.edge} style={{ left: at(now.edge) }} role="status">{seconds(left!)}</span>}
    </div>
  );
}
