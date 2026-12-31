// A film without a list of elements has only its marks to aim at. This reads the page again from
// the film's recipe and adds the list of its elements. The pictures and the shot stay as they are. A film with several
// pages has each of them read.
//   node studio/elements.mjs films/<name>
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { platesOf, recipeOf } from "./server/film.mjs";

const stop = (why) => { console.error(why); process.exit(1); };
if (!process.argv[2]) stop("usage: node studio/elements.mjs films/<name>");
const film = resolve(process.argv[2]), shot = (() => { try { return JSON.parse(readFileSync(join(film, "shot.json"), "utf8")); } catch { return stop(`There is no video in ${film}.`); } })();
for (const plate of platesOf(film, shot)) {
  const recipe = await recipeOf(film, plate);
  if (!recipe) stop(`No recipe in ${join(film, "capture")} films the page in ${relative(film, plate)}.`);
  console.log(`Reading the page in ${relative(film, plate)} again`);
  const { status } = spawnSync(process.execPath, ["engine/capture/capture.mjs", recipe, "--elements"], { cwd: dirname(import.meta.dirname), stdio: "inherit" });
  if (status !== 0) process.exitCode = status ?? 1;
}
