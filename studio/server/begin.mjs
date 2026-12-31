// From what someone named to a film that can be opened.
import { rm, stat } from "node:fs/promises";
import { basename } from "node:path";
import { short } from "./film.mjs";
import { siteIn } from "./folders.mjs";
import { fileAddress, look, makeFilm, needed, readAddress, slug, trouble } from "./make.mjs";
import { rehearse } from "./rehearse.mjs";
import { fromWindow } from "./window.mjs";

// The address of what someone named: { url }, with { where } when that says nothing to anyone and, out of a folder, with
// { folder, stop }. Or { ask } when a script has to be run for it.
export async function reach({ url, path }, run, { tell = () => {}, say = () => {}, signal } = {}) {
  if (!path) return { url };
  tell({ address: short(path) });
  const there = await stat(path).catch(() => null);
  if (!there) throw trouble("There is nothing at that path", "Check it for a typing mistake.");
  if (there.isDirectory()) { const site = await siteIn(path, run, { say, signal }); return site.ask ? site : { ...site, folder: path }; }
  if (/\.html?$/i.test(path)) return { url: fileAddress(path) };
  throw trouble("That file isn’t a web page", "Use an HTML file, or the folder of a site.");
}

// Makes a film. Gives { film }, or { ask } when it needs a yes to run a script first, or { cancelled }. `tell` hears how it goes. browser: the person brings the page to where they want it
// first, in a browser window. agent: one asks for it, and directs the film itself. called: a name for the film.
export async function begin({ address, run, browser, agent, called }, tell, signal) {
  const say = (what) => tell({ say: what }), seen = (jpg) => { picture = jpg; tell({ picture: jpg.toString("base64") }); };
  let picture, where, folder, stop, page;
  const named = readAddress(String(address ?? ""));
  try {
    await needed();
    const site = await reach(named, run, { tell, say, signal }), { url } = site;
    if (site.ask) return site;
    ({ where, stop, folder } = site);
    page = await (agent === true ? rehearse(url, { where, signal }) : browser === true ? fromWindow(url, { where: where ?? (new URL(url).host || basename(decodeURIComponent(new URL(url).pathname))), signal, tell, say, seen }) : look(url, { where, signal, say, seen }));
    if (!page) { stop?.(); return { cancelled: true }; }
    picture ??= page.picture;
    const film = await makeFilm(page, { name: slug(called ?? "") || (folder && slug(basename(folder))) || page.name, still: true, picture, folder, signal, say });
    if (signal.aborted) { await rm(film, { recursive: true, force: true }); signal.throwIfAborted(); }
    return { film };
  } catch (e) { if (signal.aborted) stop?.(); throw e; }   // a dev server that was started for it goes too
  finally { if (page?.plate) await rm(page.plate, { recursive: true, force: true }); }   // a film took it with it
}
