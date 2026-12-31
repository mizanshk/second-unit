// One drag, from the press to the moment it ends. It ends when the button comes up, wherever the pointer is by then,
// and also when that can't be heard: the next move without a button, a lost pointer, a window left behind. Escape
// puts back what was there.
import { clamp } from "./set/space";
import { beginGesture, cancelGesture, edit, endGesture, getState, isDragging, isSettling, poseNow, rangeFrom, settle, settleAfter, type Path } from "./store";

type Drag = {
  slop?: number;       // px before a press becomes a drag
  edits?: boolean;     // it changes the shot, as one step to undo; true unless given
  path?: Path;         // what it changes, if that is one thing
  start?: () => void;
  move: (e: PointerEvent) => void;
  end?: (escaped: boolean) => void;    // after a drag, however it ended
  click?: (e: PointerEvent) => void;   // the press never became a drag
};

export function follow(press: React.PointerEvent | PointerEvent, { slop = 3, edits = true, path, start, move, end, click }: Drag) {
  const { pointerId, clientX, clientY } = press, over = new AbortController();
  let moving = false;
  const on = <K extends keyof WindowEventMap>(name: K, f: (e: WindowEventMap[K]) => void) => window.addEventListener(name, f, { capture: true, signal: over.signal });
  const stop = (put = endGesture) => { over.abort(); if (!moving) return; if (edits) put(); end?.(put === cancelGesture); };
  (press.currentTarget as Element).setPointerCapture(pointerId);
  on("pointermove", (e) => {
    if (e.pointerId !== pointerId) return;
    if (!e.buttons || (moving && edits && !isDragging())) return stop();
    if (!moving) {
      if (Math.hypot(e.clientX - clientX, e.clientY - clientY) < slop) return;
      moving = true;
      if (edits) beginGesture("drag", path);
      start?.();
    }
    move(e);
  });
  on("pointerup", (e) => { if (e.pointerId !== pointerId) return; stop(); if (!moving) click?.(e); });
  on("pointercancel", (e) => { if (e.pointerId === pointerId) stop(cancelGesture); });   // the finger scrolls instead
  on("lostpointercapture", (e) => { if (e.pointerId === pointerId) stop(); });
  on("blur", (e) => { if (e.target === window) stop(); });
  on("keydown", (e) => { if (e.key === "Escape" && moving) { e.preventDefault(); e.stopPropagation(); stop(cancelGesture); } });
}

// ---------- two fingers on a trackpad, or a wheel ----------
// A scroll or a pinch is one step to undo, until it rests. Like a drag it counts once it has gone a few px, so a finger
// that only lies there changes nothing. It stays what it began as: Cmd, pressed while it glides on, makes no zoom of it.
// And when something else has ended it, as an undo or Escape does, the rest of it is not heard.
const PAUSE = 150;   // ms without a word, and the next one is another scroll
export type Turn = { first: boolean; x: number; y: number; wider: boolean };
let run = { heard: -Infinity, x: 0, y: 0, going: false, cmd: false }, width = 0, from = 0;
export function wheel(e: WheelEvent): Turn | null {
  if (e.timeStamp - run.heard > PAUSE) run = { heard: 0, x: 0, y: 0, going: isSettling(), cmd: e.metaKey };
  run.heard = e.timeStamp;
  if (run.going && !isSettling()) return null;
  const first = !run.going;
  let x = e.deltaX, y = e.deltaY;
  if (first) {
    run.x = x += run.x; run.y = y += run.y;
    if (Math.hypot(x, y) < (e.ctrlKey ? 1 : 3)) return null;
    settle(); beginGesture("held");
    from = width = poseNow(getState()).width;
    run.going = true;
  }
  settleAfter(run.cmd ? 1500 : 250, () => { run.going = false; });   // with Cmd it ends when the key comes up
  return { first, x, y, wider: e.ctrlKey || run.cmd };   // a pinch arrives as a wheel with ctrlKey
}
// How wide the picture is. Back at what it was, it is exactly that.
export const setWidth = (to: number, was: number, fine = false) => edit(["key", "width"], Math.abs(to - was) < 0.05 ? was : Number(to.toFixed(fine ? 1 : 0)));
export function zoom({ x, y }: Turn, e: WheelEvent) {
  width = clamp(width * Math.exp((y || x) * (e.ctrlKey ? 0.01 : 0.002) * (e.shiftKey ? 0.1 : 1)), ...rangeFrom("width", from));
  setWidth(width, from, e.shiftKey);
}
// On the set they bring the camera closer to what it aims at.
export function closer(e: WheelEvent) { const turn = wheel(e); if (turn) zoom(turn, e); }
