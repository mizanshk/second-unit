// A step of a page at another second, made of the pictures that are there. A page stands still most of the time, so what a
// click does can come sooner or later by itself: the rest before it gets longer and the one after it shorter, or the other
// way round. No picture is left out and their order stays, so nothing is seen that the page didn't do.
import { constants } from "node:fs";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const REST = 0.15;   // seconds in which nothing moves, at least. Less may be a pause within a movement
const frameOf = (t, fps) => Math.ceil(t * fps - 1e-4), named = (n) => `f${String(n).padStart(5, "0")}.png`;

// sources: which picture each frame shows, as in frames.json. steps: what happens on the page, in order. Gives the same for
// step n at another second, or null where there is too little rest for it.
export function movedIn(sources, steps, n, to, { fps, lead }) {
  const end = sources.length, frame = (k) => (k < steps.length ? frameOf(steps[k].at, fps) : end), by = frameOf(to, fps) - frame(n);
  // The longest rest before a step, or before the end. Between it and the step only the mouse comes near.
  const restBefore = (k) => {
    const at = frame(k), near = k < steps.length ? at - lead * fps : end;
    let from = k ? frameOf(steps[k - 1].at + (steps[k - 1].dur ?? 0), fps) : 0, rest = [at, at];
    for (let i = from + 1; i <= at; i++) if (i === at || sources[i] !== sources[i - 1]) { if (i >= near && i - from > rest[1] - rest[0]) rest = [from, i]; from = i; }
    return rest;
  };
  const [before, a] = restBefore(n), [b, after] = restBefore(n + 1);   // what comes with the step is from a to b
  if (Math.min(a - before, after - b) < REST * fps || a + by <= before || b + by >= after) return null;
  return [...sources.slice(0, a + Math.min(by, 0)), ...Array(Math.max(by, 0)).fill(sources[a - 1]), ...sources.slice(a, b), ...Array(after - b - by).fill(sources[b]), ...sources.slice(after)];
}

// Fills a folder with what was filmed in another one, with the steps of its recipe at these times. Gives whether it could.
export async function moveWithin(plate, fresh, { steps, duration, wanted = duration, fps = 60 }, times) {
  const [sources, filmed] = (await Promise.all(["frames.json", "events.json"].map((f) => readFile(join(plate, f), "utf8")))).map(JSON.parse);
  if (sources.length !== Math.round(wanted * fps)) return false;   // its seconds aren't there yet
  const does = steps.flatMap((s, i) => (s.do === "mark" ? [] : [{ ...s, to: times[i] }])), events = filmed.events.map((e) => ({ ...e }));
  let now = sources;
  for (const [n, { do: what, at, to }] of does.entries()) {
    if (to === at) continue;
    const event = events.find((e) => e.do === what && e.frame === frameOf(at, fps));
    now = event && movedIn(now, does, n, to, { fps, lead: filmed.lead });
    if (!now) return false;
    does[n].at = to;
    Object.assign(event, { at: to, frame: frameOf(to, fps) });
  }
  // Each picture under its new number, as if it had been filmed so. On this Mac's own disks a copy takes no room.
  const first = new Map(), list = now.map((was, i) => { if (!first.has(was)) first.set(was, i); return first.get(was); }), copy = (from, to) => copyFile(join(plate, from), join(fresh, to), constants.COPYFILE_FICLONE);
  await mkdir(join(fresh, "proxy"), { recursive: true });
  await Promise.all(["elements.json", "report.json"].map((f) => copy(f, f)));
  await Promise.all([...now.map((was, i) => copy(named(was), named(i))), ...[...first].map(([was, i]) => copy(join("proxy", named(was)), join("proxy", named(i))))]);
  await writeFile(join(fresh, "events.json"), JSON.stringify({ ...filmed, events }, null, 1));
  await writeFile(join(fresh, "frames.json"), JSON.stringify(list));   // last: the film is only ready once it is there
  return true;
}
