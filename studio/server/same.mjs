// Whether a page that was filmed again came back as it was left. What moves can't be compared, so only what stands still
// in the new pictures has to look like the first one; and most of what was on the page has to be there again. A small menu
// that stayed closed is few pixels: it shows by its elements, which are gone with nothing in their place.
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";

const GRID = [144, 90], NEAR = 20, OFF = 0.012, THERE = 0.6, GONE = 2, LOOKS = 16;   // cells; how far a colour may be off; the share of cells that may; the share of elements; how many may be gone with nothing in their place; pictures looked at
const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const small = async (file) => (await promisify(execFile)("ffmpeg", ["-v", "error", "-i", basename(file), "-vf", `scale=${GRID.join(":")}:flags=area`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { cwd: dirname(file), encoding: "buffer", maxBuffer: 1e6 })).stdout;

const elementsOf = async (at) => (await readJson(join(at, "elements.json"))).elements;
// How much of two boxes is in both. A word or a number that has changed is still about where it was.
const shared = (a, b) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y), both = w > 0 && h > 0 ? w * h : 0; return both / (a.w * a.h + b.w * b.h - both); };
const without = (list, others) => list.filter((e) => !others.some((o) => shared(e, o) > 0.5));

// Early on: as soon as the first new picture is taken, its elements are known.
export async function sameElements(plate, fresh) {
  const names = async (at) => (await elementsOf(at)).map((e) => e.name), was = await names(plate), is = new Set(await names(fresh));
  return !was.length || was.filter((n) => is.has(n)).length / was.length >= THERE;
}
export async function samePage(plate, fresh) {
  if (!await sameElements(plate, fresh)) return false;
  const sources = [...new Set(await readJson(join(fresh, "frames.json")))], every = Math.max(1, sources.length / LOOKS), some = sources.filter((_, i) => Math.floor(i / every) !== Math.floor((i - 1) / every));
  const was = await small(join(plate, "f00000.png")), is = [];
  for (const n of some) is.push(await small(join(fresh, `f${String(n).padStart(5, "0")}.png`)));
  let still = 0, off = 0;
  const stands = new Set();
  for (let i = 0; i < was.length; i += 3) {
    const range = [0, 1, 2].map((c) => { const all = is.map((p) => p[i + c]); return [Math.min(...all), Math.max(...all)]; });
    if (range.some(([least, most]) => most - least > NEAR)) continue;
    still++; stands.add(i / 3);
    if (range.some(([least, most], c) => was[i + c] < least - NEAR || was[i + c] > most + NEAR)) off++;
  }
  if (off > OFF * still) return false;
  const [before, now] = await Promise.all([plate, fresh].map(elementsOf)), moved = without(now, before).map((e) => e.name), { page } = await readJson(join(plate, "elements.json"));
  const gone = without(before, now).filter((e) => { const i = moved.indexOf(e.name); if (i >= 0) moved.splice(i, 1); return i < 0; });
  // The middle of each has to be where nothing moves.
  return gone.filter((e) => stands.has(Math.floor((e.y + e.h / 2) / page[1] * GRID[1]) * GRID[0] + Math.floor((e.x + e.w / 2) / page[0] * GRID[0]))).length <= GONE;
}
