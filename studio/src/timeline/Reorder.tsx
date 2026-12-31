// Dragging a scene along the row to another place among the others. A card with its pictures goes with the hand, and a line
// shows the cut it would go to.
import { useLayoutEffect, useRef, type PointerEvent } from "react";
import { follow } from "../drag";
import { move as moveScene } from "../scenes/list";
import type { Lane } from "../Timeline";
import { getView, handAt, letGo, setMoving, takeAlong, useView } from "./view";

const CARD = 160;   // px, the most of a scene that is carried
let grabbed = 0;   // px from the left of the card to the hand

export function carry(press: PointerEvent, scene: number, lanes: Lane[], width: number) {
  const scale = width / lanes.at(-1)!.to, { from, to } = lanes[scene], long = Math.min(CARD, (to - from) * scale);
  grabbed = Math.min(Math.max(handAt(press) - from * scale, 8), long - 8);
  const move = (e: globalThis.PointerEvent) => {
    const at = handAt(e), cut = lanes.filter((l) => (l.from + l.to) / 2 * scale < at).length;
    setMoving({ scene, x: at, to: cut });
    takeAlong(e, () => move(e));
  };
  follow(press, { slop: 6, edits: false, move, end: (escaped) => {
    const { moving } = getView();
    letGo(); setMoving(null);
    if (!escaped && moving) moveScene(scene, moving.to > scene ? moving.to - 1 : moving.to);
  } });
}

export function Reorder({ lanes, width }: { lanes: Lane[]; width: number }) {
  const moving = useView((v) => v.moving), canvas = useRef<HTMLCanvasElement>(null), scene = moving?.scene;
  const scale = width / lanes.at(-1)!.to, lane = scene === undefined ? null : lanes[scene], long = lane ? Math.min(CARD, (lane.to - lane.from) * scale) : 0;
  useLayoutEffect(() => {   // the pictures as they are in the row
    const strip = scene === undefined ? null : document.querySelectorAll<HTMLCanvasElement>(".strip > canvas")[scene], to = canvas.current;
    if (!strip?.width || !to) return;
    to.width = Math.round(long * strip.height / 46); to.height = strip.height;
    to.getContext("2d")!.drawImage(strip, 0, 0);
  }, [scene, long]);
  if (!moving || !lane) return null;
  const goes = moving.to !== scene && moving.to !== scene! + 1, at = moving.to < lanes.length ? lanes[moving.to].from : lanes.at(-1)!.to;
  return (
    <>
      <i className="scene-left" style={{ left: lane.from * scale, width: (lane.to - lane.from) * scale }} />
      {goes && <i className="drop-line" style={{ left: at * scale }} />}
      <div className="scene-card" style={{ left: moving.x - grabbed, width: long }}><canvas ref={canvas} aria-hidden="true" /><span>{lane.name}</span></div>
    </>
  );
}
