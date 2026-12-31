// Only while the studio is worked on (--dev). A change to its code that can't be taken in place loads the page again, and
// then what was being done goes along to the new page: the edits, the steps to undo, the playhead.
import { getState, nothingLost, packUp, subscribe, unpack } from "./store";

const KEPT = `live ${location.pathname}`;
navigation.addEventListener("navigate", ({ navigationType }) => {
  if (navigationType !== "reload" || getState().status !== "ready") return;
  // The browser keeps only so much for a page. What is too much leaves the oldest steps behind, and when not even the film
  // has room, the browser asks before it goes.
  for (let steps = getState().past.length + getState().future.length; ; steps >>= 1) {
    try { sessionStorage.setItem(KEPT, JSON.stringify(packUp(steps))); return nothingLost(); } catch { if (!steps) return; }
  }
});

const kept = sessionStorage.getItem(KEPT);
sessionStorage.removeItem(KEPT);
if (kept) {
  const ready = () => unpack(JSON.parse(kept));
  if (getState().status === "ready") ready();
  else { const off = subscribe((s) => { if (s.status === "ready") { off(); queueMicrotask(ready); } }); }   // after everything that opening the film sets
}
