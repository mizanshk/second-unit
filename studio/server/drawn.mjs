// Pictures of a shot when no page is open to draw them: from the renderer, quick rather than fine.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { frameOf } from "../../engine/scenes.js";
import { run } from "./run.mjs";

const WIDE = 960, SMALL = 480, SAMPLES = 24;   // px on the longer side, as the page draws them
let last = Promise.resolve();   // one at a time, however many ask

// times: seconds into that scene. Or frames, counted through the whole film. marks: for each of the pictures, boxes of the
// page to outline.
export function drawn(film, { shot, scene = 0, times, frames = times.map((time) => frameOf(shot, { scene, time })), small, marks }) {
  const mine = last.then(async () => {
    const temp = await mkdtemp(join(tmpdir(), "second-unit-")), size = shot.size.map((v) => 2 * Math.round(v * (small ? SMALL : WIDE) / Math.max(...shot.size) / 2));
    try {
      await writeFile(join(temp, "shot.json"), JSON.stringify(shot));
      await run(["engine/render.mjs", film, "--shot", join(temp, "shot.json"), "--still", frames.join(), "--samples", String(SAMPLES), "--size", size.join("x"), ...(marks ? ["--mark", JSON.stringify(marks)] : []), "--out", join(temp, "%i.jpg")]);
      return { jpgs: await Promise.all(frames.map((_, i) => readFile(join(temp, `${i}.jpg`), "base64"))) };
    } finally { await rm(temp, { recursive: true, force: true }); }
  });
  last = mine.catch(() => {});
  return mine;
}
