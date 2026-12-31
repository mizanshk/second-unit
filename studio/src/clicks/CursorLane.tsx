// What the cursor does, in a row of its own: where it stops on the page of each scene, which are its keyframes. Dragged in
// the picture (Grip.tsx), one of them goes elsewhere. A click can be pulled to another moment: the page is then filmed
// again with it there, and takes the place of the one before (controls/again.ts).
import { useState, type PointerEvent } from "react";
import { isAt, stopAt } from "../../../engine/cursor.js";
import { scenesOf } from "../../../engine/scenes.js";
import { follow } from "../drag";
import { outlineOf } from "../elements";
import { seconds } from "../format";
import { ClickIcon } from "../icons";
import { Name, pathOf } from "../Picking";
import { film } from "../stage";
import { getState, momentNow, moveStep, pause, set, useStore } from "../store";
import type { Lane } from "../Timeline";
import { catchAt, handAt, letGo, near, takeAlong } from "../timeline/view";
import { hasCursor } from "./cursor";
import { clicksIn, restsIn } from "./times";
import "./clicks.css";

const useStill = () => useStore((s) => (s.playing || s.trying ? -1 : s.time)), useKnown = () => ({ data: useStore((s) => s.data), waiting: useStore((s) => s.waiting) });   // -1: nothing is shown at a time that runs on

const MOVED = ", cursor moved", DOES: Record<string, string> = { hover: "Hover", move: "Move", type: "Type", drag: "Drag", drop: "Drop" };

export function CursorLane({ lanes, length, width }: { lanes: Lane[]; length: number; width: number }) {
  const known = useKnown(), all = scenesOf(useStore((s) => s.whole)), scene = useStore((s) => s.scene), now = useStill(), meant = useStore((s) => s.onCursor), [pulled, setPulled] = useState<{ key: string; t: number } | null>(null);
  if (!useStore(hasCursor)) return null;
  const { fps } = all[0], mouseOf = (lane: Lane) => known.data!.pages.find((p) => p.plate === all[lane.scene].plate.dir)?.mouse;
  const isMoved = (lane: Lane, stop: number) => { const mouse = mouseOf(lane); return !!mouse && !!all[lane.scene].cursorKeys?.some((k) => stopAt(mouse, k.filmed).n === stop); };
  const clicks = lanes.flatMap((lane) => clicksIn(known, all[lane.scene]).map((c) => ({ ...c, lane, key: `${lane.scene} ${c.n}`, stop: mouseOf(lane)?.stops.findIndex((s) => s.does === "click" && isAt(s.t, c.at, fps)) ?? -1 })));
  const rests = lanes.flatMap((lane) => restsIn(known, all[lane.scene]).map((r) => ({ ...r, lane, key: `${lane.scene} at ${r.stop}` })));
  const grab = (e: PointerEvent, { lane, key, n, t, low, high, stop }: (typeof clicks)[number]) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const at = handAt(e), { dir, from = 0 } = all[lane.scene].plate;
    let to = t;
    const move = (e: globalThis.PointerEvent) => {
      const moment = lane.from + t + (handAt(e) - at) / width * length, caught = e.altKey ? null : near(moment, { reach: 6, cuts: false }), free = Math.round(((caught ?? moment) - lane.from) * fps) / fps;
      to = Math.min(Math.max(free, low), Math.max(low, high));
      catchAt(caught !== null && to === free ? caught : null);
      setPulled({ key, t: to });
      takeAlong(e, () => move(e));
    };
    follow(e, { edits: false, move, click: () => go({ lane, stop, t }), end: (escaped) => { letGo(); setPulled(null); if (!escaped) moveStep(dir, n, Number((to + from).toFixed(4))); } });
  };
  const isOn = ({ lane, stop, t }: { lane: Lane; stop: number; t: number }) => now >= 0 && scene === lane.scene && (meant === null ? isAt(now, t, fps) : meant === stop), go = ({ lane, stop, t }: { lane: Lane; stop: number; t: number }) => { pause(); set({ scene: lane.scene, time: t, onCursor: stop }); };
  return (
    <div className="track clicks" role="group" aria-label="Cursor">
      {clicks.map((c) => {
        const pull = pulled?.key === c.key, t = pull ? pulled.t : c.t, start = c.lane.from, words = c.words || "Click";
        return (
          <button key={c.key} className="click" style={{ left: `${(start + t) / length * 100}%` }} data-held={pull || undefined} data-waits={c.waits || undefined} aria-pressed={isOn(c)}
            aria-label={`Click on ${words} at ${seconds(start + t)}`} data-tip={pull ? undefined : c.waits ? "Recording again" : `Click on “${brief(words)}”${isMoved(c.lane, c.stop) ? MOVED : ""}`} onPointerDown={(e) => grab(e, c)} onClick={(e) => { if (!e.detail) go(c); }}>
            <i><ClickIcon /></i>{pull && <span>{seconds(start + t)}</span>}
          </button>
        );
      })}
      {rests.map((r) => <button key={r.key} className="click" data-rests="" style={{ left: `${(r.lane.from + r.t) / length * 100}%` }} aria-pressed={isOn(r)} aria-label={`${DOES[r.does]} at ${seconds(r.lane.from + r.t)}`} data-tip={`${DOES[r.does]}${isMoved(r.lane, r.stop) ? MOVED : ""}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => go(r)}><i><ClickIcon ring={false} /></i></button>)}
    </div>
  );
}
const brief = (words: string) => (words.length > 24 ? `${words.slice(0, 24).replace(/\s+\S*$/, "")}…` : words);   // a card's words are all that is on it

// With the playhead on a click, what it hits is shown on the picture.
export function ClickHere() {
  const known = useKnown(), shot = useStore((s) => s.shot), now = useStill(), [sw, sh] = useStore((s) => s.view), here = clicksIn(known, shot).find((c) => !c.waits && isAt(now, c.t, shot.fps));
  if (!here) return null;
  const [x, y, w, h] = here.box!, shape = outlineOf({ x, y, w, h }), spot = shot.cursor?.hidden && film!.project(here.point!, momentNow(getState()));
  return (
    <div className="overlay click-here">
      <svg width={sw} height={sh}><path className="outline over" d={pathOf(shape)} /></svg>
      {spot && <i className="click-spot" style={{ left: spot[0], top: spot[1] }} />}
      {shape.length > 0 && <Name of={shape}><span>Click on {here.words}</span></Name>}
    </div>
  );
}
