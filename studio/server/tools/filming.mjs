// Looking at a page, filming it as a scene, and letting the person sign in where that is needed.
import { isDeepStrictEqual } from "node:util";
import { placed } from "../../../engine/cut.js";
import { scenesOf } from "../../../engine/scenes.js";
import { checkName, fault, filmedWith, marksOf, short } from "../film.mjs";
import { goodSteps } from "../steps.mjs";
import { addressIn, HOW, number, round, say, scene, sceneOf, tool } from "./shared.mjs";

const LEAST = 0.5, MOST = 20, LONGEST = 200e3;   // seconds of a scene; letters of a page an agent writes
const text = { type: "string" }, step = { do: { type: "string", enum: ["click", "hover", "type", "set", "press", "scroll", "wait"] }, target: text, text, value: text, key: text, by: number, seconds: number };
const list = (description, more) => ({ type: "array", items: { type: "object", properties: { ...step, ...more }, required: ["do", ...Object.keys(more ?? {})], additionalProperties: false }, description });
const steps = list(`What brings the page to its state first, in order. A target is a thing as look_at_page names it: its words, what the code calls it, or its target, which fits it alone. If several fit, nothing is done and you get them to choose from. click {target}, hover {target}, type {target, text}, set {target, value} for a list or a slider, press {key}, scroll {by: px, target?}, wait {seconds}. A scene begins about 4 seconds after the last of them, so what a click sets off sooner belongs in "during". They are really done, on the page as it is, and again each time it is looked at or filmed. So never let one send, buy, publish or delete something on a site that others use, or where the person is signed in, unless they asked for exactly that.`);

export const filmless = ["look_at_page", "sign_in"];
export const tools = [
  tool("look_at_page", "Look at a page", "Opens a page out of sight and gives a picture of it and what is on it, each thing with a target for steps and its box in page px. With steps you see it after them, and hear what each click really hit and whether anything changed. Films nothing. Find the screens of an app this way before you film them. The page is always 1440 x 900.", {
    address: { type: "string", description: "A web address, also one on this computer, a folder with a site that runs, or an HTML file." }, steps }, ["address"], false, "acts"),
  tool("film_scene", "Film a scene", "Films a page as a new scene, which is in the video at once: first as a still, then with its motion, filmed behind it. It gets a calm camera, which you then direct with change_shot. If a step doesn’t work, nothing is filmed and you hear why. Scenes come in the order you ask for them, so don’t wait between calls.", {
    address: { type: "string", description: "As for look_at_page. Left out, it is the page of the first scene, or of the one to replace." },
    html: { type: "string", description: "Instead of an address: a whole HTML document of your own, such as a title card." },
    steps, during: list(`What happens while it is filmed: the same steps without wait, each with "at", its second in the scene. A click shows best after about a second of rest. A scroll takes 1 second, or its "seconds", up to 10: a long way needs more.`, { at: number }),
    seconds: { type: "number", description: `How long the scene is, ${LEAST} to ${MOST}. Left out, 4.` }, name: { type: "string", description: "What the person reads on the timeline." }, css: { type: "string", description: "Extra CSS, such as to hide something in the video." },
    after: { type: "integer", description: "The scene it comes after, 0 for the start. Left out, it comes last." }, replace: { type: "integer", description: "The scene to film anew. It keeps its place, and its camera if that is not too long." } }, [], false, "acts"),
  tool("move_click", "Move a click", "Lets one click in a scene happen at another second, as one step the person can undo. What was filmed is mostly enough for that. Where too much happens around it the page is filmed again, and then its site has to be running. You hear when it isn’t: start it yourself.", {
    scene, at: { type: "number", description: "When it happens now, in seconds of the scene, as read_shot tells." }, to: { type: "number", description: "When it should happen. It stays between what comes before and after it on the page." } }, ["at", "to"], false, "acts"),
  tool("sign_in", "Let the person sign in", "For a page that answers that it needs a sign-in. Opens a browser window on the person’s screen, so tell them first: they sign in there and close it, and this ends. From then on pages of that site are filmed with that sign-in. Signing in inside this app’s own preview doesn’t reach the camera: that films with a browser of its own, and a browser only knows who has signed in to it. Nothing they type is seen or kept.", { address: { type: "string", description: "The page that asked for it." } }, ["address"], false, "opens"),
];

export function does(desk) {
  const { film, page, agent, studio, project, signal, filming, oneByOne, expect } = desk;
  async function siteAt(address) {
    const at = addressIn(project, address), site = await studio.camera.at(at, signal);
    if (site.ask) throw fault(409, `This site isn’t running: ${HOW(site.ask, short(at))}. Start it yourself, in the background, and give the address it prints`);
    return site;
  }

  async function filmed({ address, html, steps, during, seconds, name, css, after, replace }, coming) {
    const on = await page.ask("shot"), { take, shot } = agent.seen.get(film) ?? {}, known = take === on.take ? shot : on.shot, all = scenesOf(known);
    const which = (n, least, what) => { if (n === undefined || (what === "after" && n === 0)) return n; if (!Number.isInteger(n) || n < least || n > all.length) throw fault(422, `"${what}" is the number of a scene, ${least} to ${all.length}`); return { name: all[n - 1].name, dir: all[n - 1].plate.dir }; };
    const behind = which(after, 0, "after"), instead = which(replace, 1, "replace"), where = { ...(instead ? { replace: instead } : behind === undefined ? {} : { after: behind || null }) };
    if (instead) coming.again(instead.name ?? "Scene 1");
    const long = seconds ?? (instead ? Math.min(all[replace - 1].duration, MOST) : 4);
    if (!(typeof long === "number" && long >= LEAST && long <= MOST)) throw fault(422, `"seconds" goes from ${LEAST} to ${MOST}`);
    const how = { steps: goodSteps(steps), during: goodSteps(during, long), length: long, css, name: name?.trim() || undefined, signal }, alone = on.shot.scenes ? undefined : await studio.camera.nameOf(film, on.shot.plate.dir);
    const site = html !== undefined ? await studio.camera.card(film, name ?? "", html) : address !== undefined ? await siteAt(address) : await studio.camera.of(film, (instead ?? { dir: all[0].plate.dir }).dir, signal);
    const { scene, page: shown, about } = await studio.camera.film(film, site, how);
    if (alone) where.alone = alone;
    const { shot: now, at } = await page.ask("scene", { scene: { ...scene, ...(how.name && { name: how.name }) }, page: shown, where, last: coming.last() });
    filming.start();

    // What the agent knows of the shot has the scene from now on, so it can direct it without reading everything again.
    const its = scenesOf(now)[at], names = (shot) => scenesOf(shot).map((s) => s.name), marks = Object.fromEntries(await Promise.all(all.map(async (s) => [s.plate.dir, await marksOf(film, s)])));
    const told = take === on.take && placed(shot, { ...scene, name: its.name }, where, (dir) => (dir === shown.plate ? shown.marks : marks[dir]) ?? {}), knows = told && isDeepStrictEqual(names(told.film), names(now));
    if (knows) agent.seen.set(film, { take, shot: told.film }); else agent.seen.delete(film);
    return { its, at, now, about, knows };
  }

  const comes = async (f) => { const coming = expect(); try { return await f(coming); } finally { coming.over(); } };

  return {
    async look_at_page({ address, steps }) { const how = goodSteps(steps); return studio.camera.look(await siteAt(address), how, signal); },
    async film_scene(given) {
      const { address, html, name, css, after, replace } = given;
      if (name !== undefined) checkName(name);
      if (html !== undefined && (address !== undefined || typeof html !== "string" || !/<\w/.test(html) || html.length > LONGEST)) throw fault(422, address !== undefined ? `give an "address" or "html", not both` : `"html" is a whole HTML document of at most ${LONGEST} letters`);
      if (css !== undefined && typeof css !== "string") throw fault(422, `"css" is text`);
      if (after !== undefined && replace !== undefined) throw fault(422, `give "after" or "replace", not both`);
      const { its, at, now, about, knows } = await comes((coming) => oneByOne(() => { signal.throwIfAborted(); return filmed(given, coming); })), { moves, picture, elements, later, clicks } = about;
      return [...say({ scene: at + 1, ...(now.scenes && { scenes: now.scenes.map((s) => s.name) }), seconds: its.duration, keys: its.keys,
        elements, ...(Object.keys(later).length && { there_at_the_end: later }),
        motion: moves ? "It is being filmed now. Until then see_picture shows the first picture of the page at every moment." : "None: nothing moves on this page, so it is a still.", ...(clicks.length && { clicks }),
        next: knows ? "Direct its camera with change_shot. What is there only at the end can be aimed at by name, too." : "Read the shot, then direct its camera with change_shot." }), ...(given.during?.length ? [...say("The page as the scene ends:"), { type: "image", data: picture.toString("base64"), mimeType: "image/jpeg" }] : [])];
    },
    async move_click({ scene: n, at, to }) {
      if (![at, to].every(Number.isFinite)) throw fault(422, `"at" and "to" are seconds of the scene`);
      const on = await page.ask("shot"), i = sceneOf(n, on.shot, on), { plate, fps } = scenesOf(on.shot)[i], from = plate.from ?? 0, { steps = [], vars = {} } = await filmedWith(film, plate);
      const clicks = steps.flatMap((s, k) => (s.do === "click" ? [{ k, at: round(s.at - from), on: s.words }] : [])), its = clicks.find((c) => Math.abs(c.at - at) < 1 / fps);
      if (!its) throw fault(422, clicks.length ? `there is no click at ${at} s of scene ${i + 1}. There are ${clicks.map((c) => `${c.at} (${c.on})`).join(", ")}` : `nothing is clicked in scene ${i + 1}`);
      const { page: shown } = await desk.vary({ plate: plate.dir, vars, times: steps.map((s, k) => (k === its.k ? round(Math.round((to + from) * fps) / fps, 4) : s.at)) }, () => {}, signal);
      await page.ask("other", { from: plate.dir, page: shown, about: `Click on “${its.on}” moved` });
      agent.seen.delete(film);
      return say({ scene: i + 1, clicks: shown.steps.filter((s) => s.do === "click").map((s) => ({ at: round(s.at - from), on: s.words })), next: "Read the shot again before you change it." });
    },
    async sign_in({ address }) {
      const site = await siteAt(address);
      await studio.camera.signIn(site);
      return say("The person has closed the window. Look at the page again to see whether it opens now.");
    },
  };
}
