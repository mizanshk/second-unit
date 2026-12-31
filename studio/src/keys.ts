// Keyboard shortcuts that work anywhere on the page.
import { deleteHere } from "./clicks/cursor";
import { elements, refOf, walk } from "./elements";
import { byTab, isSave, keyOf, TEXT, watchFocus } from "./focus";
import { sounds } from "./music/sound";
import { duplicate, remove, split } from "./scenes/list";
import { fit, zoomBy } from "./timeline/view";
import { back, chooseLit, isNoting, turn } from "./notes/noting";
import { ask, isSetOpen, showSet } from "./set/open";
import { addKey, cancelGesture, cancelPick, choose, closeCompare, closePanel, frameOf, framesOf, getState, goToKey, isDragging, isSettling, momentNow, newTake, nudgeKey, openPanel, redo, save, seekFrame, set, settle, startPick, stepKey, togglePlay, undo } from "./store";

// A button answers its shortcut the way it answers a click.
function press(keys: string) {
  const button = document.querySelector(`[data-keys="${keys}"]`);
  button?.setAttribute("data-pressed", "");
  setTimeout(() => button?.removeAttribute("data-pressed"), 150);
}

const front = () => document.querySelector(".modal[aria-modal='true']");   // a window in front of everything
function onKeyDown(e: KeyboardEvent) {
  const s = getState(), key = keyOf(e), target = e.target as HTMLInputElement;
  if (front() && !isSave(e)) return;   // it has the keys, also when nothing in it does
  if (e.metaKey || e.ctrlKey) {
    if (key === "s") { e.preventDefault(); if (!e.repeat) { press("⌘S"); save(); } }
    if (key === "z" && target.matches(TEXT) && target.value !== target.defaultValue) return;   // half typed: it takes back letters
    if (key === "z" && s.status === "ready") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    return;
  }
  if (s.status !== "ready" || target.matches(TEXT)) return;
  const act = (f: () => void) => { e.preventDefault(); f(); };
  if (isDragging()) return act(() => {});   // the hand on the mouse goes first
  if (key === "escape" && isSettling()) return act(cancelGesture);   // a scroll or a pinch is put back like a drag
  const free = !s.panel && !s.compare;   // an open panel has the keyboard, and while takes are compared there is no picture to work on
  // Tab can put the keyboard on a key marker. Then that is the key meant.
  const marker = byTab(target) && target.matches(".key") ? () => goToKey([...target.parentElement!.children].indexOf(target), Number(target.parentElement!.dataset.scene)) : byTab(target) && target.matches(".cursor-key") ? () => target.click() : () => {};
  if (e.altKey && key !== "[" && key !== "]") {   // on many keyboards those two are written with Option
    if (!s.pick && free && (key === "arrowleft" || key === "arrowright")) act(() => { if (!e.repeat) marker(); nudgeKey((key === "arrowleft" ? -1 : 1) * (e.shiftKey ? 10 : 1)); });
    return;
  }

  if (key === "t" && !e.repeat) return act(() => { if (e.shiftKey) newTake(); else { press("T"); openPanel("takes"); } });
  if (key === "r" && !e.repeat) return act(() => { press("R"); openPanel("render"); });
  const way = ({ arrowup: "out", arrowdown: "in", arrowright: "next", arrowleft: "back" } as const)[key];
  if (s.pick) {   // up goes out to the element around the lit one, down back in, left and right to the ones beside it; Enter picks
    if (key === "escape") return act(cancelPick);
    if (key === "enter" && s.hover !== null) return act(() => choose(refOf(elements()[s.hover!])));
    if (way) return act(() => walk(way));
  }
  if (s.panel && key === "escape") return act(closePanel);
  if (isNoting() && key === "escape") return act(back);
  if (isNoting() && !s.playing) {   // the same keys for what a note is about, but Enter presses a button that Tab has reached
    if (key === "enter" && s.hover !== null && !byTab(target)) return act(() => chooseLit(e.shiftKey));
    if (way) return act(() => walk(way));
  }
  if (s.compare && key === "escape") return act(closeCompare);

  // A button that has the keyboard, because Tab or an open panel put it there, answers to Space itself.
  if ((byTab(target) || target.closest(".sheet, .popover")) && (key === " " ? target.matches("button, input") : target.matches("input[type=radio]"))) return;   // Tab went there, so it has its own keys
  const frame = frameOf(s.whole, momentNow(s)), jump = e.shiftKey ? 10 : 1;
  if (key === " ") act(() => { if (!e.repeat) { press("Space"); togglePlay(); } });
  else if (key === "arrowleft") act(() => seekFrame(frame - jump));
  else if (key === "arrowright") act(() => seekFrame(frame + jump));
  else if (key === "[") act(() => stepKey(-1));
  else if (key === "]") act(() => stepKey(1));
  else if (key === "home" || key === "end") act(() => seekFrame(key === "home" ? 0 : framesOf(s.whole) - 1));
  else if (key === "=" || key === "+") act(() => { press("+"); zoomBy(1); });
  else if (key === "-" || key === "_") act(() => { press("−"); zoomBy(-1); });
  else if (e.repeat || !free) return;
  else if (key === "a") act(() => { press("A"); startPick("at"); });
  else if (key === "f") act(() => { press("F"); startPick("focus"); });
  else if (key === "n") act(() => { press("N"); turn(!isNoting()); });
  else if (key === "o") act(() => { press("O"); set({ markers: !s.markers }); });
  else if (key === "p") act(() => { press("P"); set({ sharp: !s.sharp }); });
  else if (key === "v") act(() => { press("V"); showSet(!isSetOpen()); });
  else if (key === "." && isSetOpen()) act(() => { press("."); ask.fit(); });
  else if (key === "m" && sounds(s)) act(() => { press("M"); set({ muted: !s.muted }); });
  else if (key === "k") act(() => { press("K"); addKey(); });
  else if (key === "l") act(() => { press("L"); set({ loop: !s.loop }); });
  else if (key === "z" && e.shiftKey) act(() => { press("⇧Z"); fit(); });
  else if (key === "s") act(() => { press("S"); split(); });
  else if (key === "d") act(() => { press("D"); duplicate(); });
  else if ((key === "backspace" || key === "delete") && e.shiftKey) act(() => { press("⇧⌫"); remove(); });
  else if (key === "backspace" || key === "delete") act(() => { marker(); deleteHere(); });
}
export function bindKeys() {
  watchFocus();
  // Capture, so that Enter picks an element even while a button has the keyboard; everything else waits its turn.
  window.addEventListener("keydown", (e) => { if (getState().pick && !front() && ["Enter", "Escape"].includes(e.key)) { onKeyDown(e); e.stopPropagation(); } }, true);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", (e) => { if (e.key === "Alt" || e.key === "Meta" || e.key.startsWith("Arrow")) settle(); });
  window.addEventListener("blur", settle);
}
