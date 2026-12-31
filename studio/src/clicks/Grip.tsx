// The cursor is taken hold of right in the picture, where it is drawn, and put where it should be. What moves is the stop
// it is at, whose mark lights up on the row. Back near what was clicked it snaps onto it.
import { useState } from "react";
import type { Point } from "../../../engine/film.js";
import { cursorSize, SHAPE_BOX, stopAt } from "../../../engine/cursor.js";
import { follow } from "../drag";
import { tenth } from "../elements";
import { spotOf } from "../hands";
import { film } from "../stage";
import { getState, momentNow, set, useStore } from "../store";
import { filmedNow, mouseHere, placeOf, putCursor } from "./cursor";

const LEAST = 24, SNAP = 4;   // px it can be taken hold of by, however small it is; and how close to where it was filmed it snaps back

export function Grip() {
  const now = useStore((s) => (s.playing || s.trying ? null : momentNow(s))), shot = useStore((s) => s.shot), [held, setHeld] = useState(false);
  useStore((s) => s.view); useStore((s) => s.data);
  const at = now && film!.pointerAt(now)?.at, mouse = at && mouseHere(getState());
  if (!mouse) return null;
  const { n, part } = stopAt(mouse, filmedNow(getState())), filmed = mouse.stops[n].at;
  if (Math.min(...part) < 0.5) return null;   // it only just comes in
  const size = cursorSize(shot), [w, h] = SHAPE_BOX.map((v) => v * size), corners = [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => film!.project([at[0] + x, at[1] + y], now));
  if (corners.some((c) => !c)) return null;   // behind the camera
  const [x, y] = [0, 1].map((k) => { const all = corners.map((c) => c![k]), low = Math.min(...all), long = Math.max(...all) - low, side = Math.max(long, LEAST); return { from: low - (side - long) / 2, side }; });
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0 || e.altKey) return;   // with Option the picture turns
    e.stopPropagation();   // or it would move the picture
    const on = (e: { clientX: number; clientY: number }) => film!.unproject(spotOf(e), momentNow(getState())), from = on(e), was = placeOf(getState(), n);
    if (!from) return;
    let snaps = !!was;
    follow(e, {
      path: ["cursorKeys"],
      start: () => setHeld(true),
      move: (e) => {
        const to = on(e);
        if (!to) return;
        const next = [0, 1].map((k) => tenth((was ?? filmed)[k] + (to[k] - from[k]) / part[k])) as Point, [a, b] = [next, filmed].map((p) => film!.project(p, momentNow(getState()))), near = !!a && !!b && Math.hypot(a[0] - b[0], a[1] - b[1]) < SNAP;
        snaps ||= !near;
        putCursor(n, near && snaps && !e.altKey ? undefined : next);
      },
      end: (escaped) => { setHeld(false); if (!escaped) set({ onCursor: n }); },
    });
  };
  return <div className="overlay" aria-hidden="true"><span className="marker grip" data-held={held || undefined} data-tip={held ? undefined : "Drag to move"} style={{ left: x.from, top: y.from, width: x.side, height: y.side }} onPointerDown={down} /></div>;
}
