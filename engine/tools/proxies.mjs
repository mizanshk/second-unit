// Small copies of a film's plate frames, for playing and dragging in the studio.
//   node engine/tools/proxies.mjs films/my-film [plate folder]      (run after every capture, once manifest.mjs has run)
// Writes <plate>/proxy/fNNNNN.png at twice the page size, one for each distinct frame of every plate in the shot.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { scenesOf } from "../scenes.js";

const [film, other] = process.argv.slice(2);   // other: only this plate, which is to take the place of one of the film's own
if (!film) { console.error("usage: node engine/tools/proxies.mjs <video folder> [plate folder]"); process.exit(2); }
const plates = other ? [resolve(other)] : [...new Set(scenesOf(JSON.parse(readFileSync(resolve(film, "shot.json"), "utf8"))).map((scene) => resolve(film, scene.plate.dir)))];
for (const dir of plates) {
  const { clip } = JSON.parse(readFileSync(join(dir, "events.json"), "utf8")), w = clip.width * 2, h = clip.height * 2, out = join(dir, "proxy");
  const queue = [...new Set(JSON.parse(readFileSync(join(dir, "frames.json"), "utf8")))], count = queue.length;
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out);
  // ffmpeg works inside the folder, because a % in a path means a number to it.
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let n; (n = queue.shift()) !== undefined;) {
      const name = `f${String(n).padStart(5, "0")}.png`;
      const [code] = await once(spawn("ffmpeg", ["-y", "-v", "error", "-i", name, "-vf", `scale=${w}:${h}:flags=lanczos`, join("proxy", name)], { cwd: dir, stdio: "inherit" }), "close");
      if (code) throw new Error(`ffmpeg failed on ${name} (${code})`);
    }
  }));
  console.log(`${count} proxies at ${w}x${h} in ${out}`);
}
