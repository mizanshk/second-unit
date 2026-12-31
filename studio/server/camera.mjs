// What an agent's tools do with the camera (tools/filming.mjs). It is apart from them because it needs a browser, and they
// are also loaded where only their descriptions are wanted. A site is { url, where?, folder? }, and
// { card } for a page the agent has written.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { reach } from "./begin.mjs";
import { fault, recipeOf } from "./film.mjs";
import { addressOf } from "./filming.mjs";
import { addPage, fileAddress, needed, placeOf, readAddress, slug } from "./make.mjs";
import * as rehearsal from "./rehearse.mjs";
import { signInAt } from "./window.mjs";

// The site at an address, or { ask } when a script has to be run for it first.
export const at = async (address, signal) => reach(readAddress(address), undefined, { signal });
// The one a scene of the film shows, wherever it is by now.
export async function of(film, dir, signal) {
  const file = await recipeOf(film, resolve(film, dir));
  if (!file) throw fault(422, `the video doesn’t say where that page is from. Give an "address"`);
  const recipe = JSON.parse(await readFile(file, "utf8"));
  return { url: await addressOf(recipe, signal), folder: recipe.folder, card: recipe.card };
}
// What the scene of this page was called when it was filmed. A film doesn't say as long as that is its only one.
export async function nameOf(film, dir) { const file = await recipeOf(film, resolve(film, dir)); return file && JSON.parse(await readFile(file, "utf8")).scene; }
// A page the agent has written, such as a title. It stays with the film, so that it can be filmed again.
export async function card(film, name, html) {
  const folder = join(film, "pages"), words = slug(name) || "card";
  await mkdir(folder, { recursive: true });
  for (let i = 1; ; i++) {
    const file = join(folder, `${words}${i > 1 ? `-${i}` : ""}.html`);
    try { await writeFile(file, html, { flag: "wx" }); return { url: fileAddress(file), card: true, made: file }; } catch (e) { if (e.code !== "EEXIST") throw e; }
  }
}

export const look = ({ url, where }, steps, signal) => rehearsal.look(url, { where, steps, signal });
// Gives the scene and its page as addPage does, and what there is to say of it.
export async function film(into, { url, where, folder, card, made }, { signal, name, ...how }) {
  let page;
  try {
    await needed();
    page = await rehearsal.rehearse(url, { where, signal, card, ...how });
    return { ...await addPage(into, { ...page, scene: name }, { still: true, folder, signal }), about: page.about };
  } catch (e) { if (made) await rm(made, { force: true }); throw e; }
  finally { if (page) await rm(page.plate, { recursive: true, force: true }); }
}
export async function signIn({ url, where = placeOf(url) }) {
  if (!/^https?:/.test(url)) throw fault(422, "a file has nobody to sign in to. Give the address of the page that asked for it");
  return signInAt(url, where);
}
