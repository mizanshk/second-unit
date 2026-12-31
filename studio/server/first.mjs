// "npx second-unit yoursite.com": a first take of that page, so that the studio opens on something to try the controls on.
// The film itself is still made with the person's agent, which finds this one when it is started in the same folder.
import { existsSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { belongTo, firstTake } from "./film.mjs";
import { send } from "./finding.mjs";
import { readAddress, trouble } from "./make.mjs";
import { remember } from "./running.mjs";
import { FILMS } from "./where.mjs";

// What was typed, as { url } or { path }. In a terminal "." and "site/index.html" are meant from the folder one is in. A folder
// can be called like a site, and then the site is meant.
export function typedAddress(text) {
  const here = resolve(text);
  if (/^\.{1,2}(\/|$)/.test(text) || (/\.html?$/i.test(text) && existsSync(here))) return there(here);
  try { const named = readAddress(text); return named.path ? there(named.path) : named; } catch (e) { if (!existsSync(here)) throw e; return { path: here }; }
}
function there(path) {
  if (!existsSync(path)) throw trouble(`There is nothing at ${path}`, "Check it for a typing mistake.");
  return { path };
}
// The project it goes with: the folder that was named, or the one the terminal is in. None for the home folder and the root of the disk.
function projectOf({ path }) {
  const folder = realpathSync(path ? (statSync(path).isDirectory() ? path : dirname(path)) : process.cwd());
  return ["/", realpathSync(homedir())].includes(folder) ? null : folder;
}

// Films it in that studio, and says how it goes. Gives the film's address, or null when there is none and it has said why.
export async function filmFirst(studio, named, say) {
  let end, run;
  const ask = async () => { end = null; await send(studio, "/api/start", { method: "POST", body: { address: named.path ?? named.url, run }, line: (l) => { const { say: what, picture, ...rest } = JSON.parse(l); if (what) say(`${what}…`); if (Object.keys(rest).length) end = rest; } }); };
  await ask();
  if (end?.ask) {
    const { command, script, first } = end.ask;
    if (first) { say("", `This site’s packages aren’t installed yet. Run “${first}” in its folder first, then type this again.`); return null; }
    const yes = process.stdin.isTTY && await answer(`  This site isn’t running. Start it with “${command}”? (y/n) `);
    if (!yes) { say("", `This site isn’t running. Start it with “${command}”, then type this again.`); return null; }
    run = script; await ask();
  }
  if (!end?.film) { const { title = "The studio stopped before it was done", detail = "Type this again. It starts by itself." } = end?.trouble ?? {}; say("", `${title}. ${detail}`); return null; }
  const name = decodeURIComponent(end.film.split("/")[2]), film = join(FILMS, name), project = projectOf(named);
  await firstTake(film);
  if (project) { await belongTo(film, project); remember(project, name); }
  return end.film;
}
async function answer(question) {
  const line = createInterface({ input: process.stdin, output: process.stdout });
  try { return /^\s*y/i.test(await line.question(question)); } finally { line.close(); }
}
