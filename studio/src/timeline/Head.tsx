// What stands above the timeline: what can be done to the scene on screen, the keyframe at the playhead, and how close one looks.
import type { KeyboardEvent, PointerEvent } from "react";
import { clamp } from "../set/space";
import { deleteHere, movedNow } from "../clicks/cursor";
import { follow } from "../drag";
import { CopyIcon, FitIcon, MinusIcon, PlusIcon, SplitIcon, TrashIcon, ZoomInIcon, ZoomOutIcon } from "../icons";
import { canSplit, duplicate, remove, split } from "../scenes/list";
import { addKey, keyNow, lengthOf, useStore } from "../store";
import { Keycap } from "../Tooltip";
import { closeness, fit, useView, zoomAt, zoomBy } from "./view";
import { Button } from "../ui/Button";
import "./timeline.css";

export function TimelineHead() {
  const ready = useStore((s) => s.status === "ready"), moved = useStore((s) => s.status === "ready" && movedNow(s) !== null), onKey = useStore((s) => s.status === "ready" && keyNow(s) >= 0) || moved;
  return (
    <header className="timeline-head">
      <b>Timeline</b>
      {ready && <SceneTools />}
      {onKey && <Button kind="icon" onClick={deleteHere} aria-label={moved ? "Put the cursor back where it was" : "Delete the keyframe at the playhead"} data-tip={moved ? "Reset cursor" : "Delete keyframe"} data-keys="⌫"><MinusIcon /><Keycap>⌫</Keycap></Button>}
      {ready && <Button kind="icon" onClick={() => addKey()} aria-label="Add a keyframe at the playhead" data-tip="Add keyframe" data-keys="K"><PlusIcon /><Keycap>K</Keycap></Button>}
      {ready && <Zoom />}
    </header>
  );
}

function SceneTools() {
  const can = useStore((s) => !s.playing && canSplit(s) || s.playing), several = useStore((s) => "scenes" in s.whole);
  return (
    <div className="scene-tools" role="group" aria-label="The scene">
      <Button kind="icon" disabled={!can} onClick={split} aria-label="Split the scene at the playhead" data-tip="Split scene" data-keys="S"><SplitIcon /></Button>
      <Button kind="icon" onClick={() => duplicate()} aria-label="Duplicate the scene" data-tip="Duplicate scene" data-keys="D"><CopyIcon /></Button>
      <Button kind="icon" disabled={!several} onClick={() => remove()} aria-label="Delete the scene" data-tip="Delete scene" data-keys="⇧⌫"><TrashIcon /></Button>
    </div>
  );
}

function Zoom() {
  const scale = useView((v) => v.scale), wide = useView((v) => v.wide), trimming = useView((v) => !!v.trimming);
  useStore((s) => lengthOf(s.whole));
  const u = wide && !trimming ? closeness() : 0, all = scale === null || trimming;
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const { left, width } = e.currentTarget.firstElementChild!.getBoundingClientRect(), to = (e: { clientX: number }) => zoomAt(clamp((e.clientX - left) / width, 0, 1));
    to(e);
    follow(e, { slop: 0, edits: false, move: to });
  };
  const keyDown = (e: KeyboardEvent) => {
    const to = { ArrowRight: u + 0.05, ArrowUp: u + 0.05, ArrowLeft: u - 0.05, ArrowDown: u - 0.05, Home: 0, End: 1 }[e.key];
    if (to === undefined || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault(); e.stopPropagation();
    zoomAt(clamp(to, 0, 1));
  };
  return (
    <div className="zoom" role="group" aria-label="Zoom">
      <Button kind="icon" disabled={all} onClick={() => zoomBy(-1)} aria-label="Zoom out" data-tip="Zoom out" data-keys="−"><ZoomOutIcon /></Button>
      <div className="zoom-slider" role="slider" tabIndex={0} aria-label="Zoom" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(u * 100)} onPointerDown={drag} onKeyDown={keyDown}><i style={{ "--at": u } as React.CSSProperties} /></div>
      <Button kind="icon" disabled={u >= 0.999} onClick={() => zoomBy(1)} aria-label="Zoom in" data-tip="Zoom in" data-keys="+"><ZoomInIcon /></Button>
      <Button kind="icon" disabled={all} onClick={fit} aria-label="Zoom to fit" data-tip="Zoom to fit" data-keys="⇧Z"><FitIcon /></Button>
    </div>
  );
}
