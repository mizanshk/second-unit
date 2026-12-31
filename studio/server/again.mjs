// Filming a page again: its recipe makes a new plate beside the one that is there, and the person chooses between the two.
// Or with other values of its own, for a control in the side panel, or with its clicks at other times: then it becomes a page
// beside the first.
import { existsSync, mkdirSync, readdirSync, renameSync } from "node:fs";
import { cp, readdir, readFile, rm, stat } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { goodVars } from "./controls.mjs";
import { fault, pageOf, PLATES, recipeOf } from "./film.mjs";
import { addressOf, answers, keepMarks } from "./filming.mjs";
import { capture, trouble } from "./make.mjs";
import { moveWithin } from "./moved.mjs";
import { readRecipe, writeRecipe } from "./profile.mjs";
import { rerun } from "./rehearse.mjs";
import { run, sweep, unfinished } from "./run.mjs";

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const OTHER = /@\d+$/, KEPT = 30 * 24 * 3600e3;   // ms: a studio page left open can still hold one in edits that aren't saved

export function agains(film, { send, rendering, inTurn, plateNow, filming }) {
  const plates = join(film, "public", "plates");
  let choice = null, busy = false;   // choice: what waits for an answer
  if (existsSync(plates)) for (const f of readdirSync(plates)) { const [, its] = /^(.+\.again)-\d+(\.old)?$/.exec(f) ?? []; if (its) sweep(plates, its); }   // never by the name of a page: page-2 is one too
  const now = () => choice?.told ?? null;
  const drop = async () => { const { fresh } = choice ?? {}; choice = null; if (fresh) await rm(fresh, { recursive: true, force: true }); };

  tidy().catch(() => {});

  // The recipe of a page for another time, and one picture by it in a folder of its own.
  const anew = ({ wanted, ...old }) => ({ ...old, duration: wanted ?? old.duration, ...(old.window && { now: new Date().toISOString() }) });   // someone who is signed in sees today
  async function oneOf(recipe, at, fresh, signal) {
    await capture({ ...recipe, url: await addressOf(recipe, signal) }, fresh, { seconds: 1 / (recipe.fps ?? 60), signal }).catch((e) => { signal.throwIfAborted(); throw e.trouble ? e : /ERR_|Timeout/.test(e.message) ? trouble("The page doesn’t answer", "Check that it opens in your browser, then try again.") : trouble("The page couldn’t be recorded again", e.message); });
    const [was, is] = await Promise.all([at, fresh].map((p) => readJson(join(p, "report.json"))));
    if (is.signIn && !was.signIn) throw trouble("The page asks for a sign-in", "Open it in the browser window, sign in there and close the window. Then record it again.");
    await run(["engine/tools/proxies.mjs", film, fresh], { signal });
    signal.throwIfAborted();
  }

  // plate: as the shot names it. shot: the one on the screen, for the names its keyframes use; else the saved one.
  async function start({ plate, shot }, tell, signal) {
    const at = resolve(film, String(plate)), file = dirname(at) === plates && await recipeOf(film, at);
    if (!file) throw trouble("This page can’t be recorded again", "The studio doesn’t know how it was recorded. Add the page as a new scene instead.");
    if (busy) throw trouble("A page is already being recorded again", "Wait until it’s done, or cancel it.");
    if (filming.now()) throw trouble("The page’s animations are still being recorded", "Wait until they are in the video, then record it again.");
    busy = true;
    const fresh = join(plates, unfinished(`${basename(at)}.again`));
    try {
      await drop();
      const recipe = anew(await readRecipe(file));
      tell({ say: "Recording the page again" });
      await rm(fresh, { recursive: true, force: true });
      await oneOf(recipe, at, fresh, signal);

      const marks = new Set([...(await readJson(join(fresh, "events.json"))).events.filter((e) => e.box), ...(recipe.steps ?? []).filter((e) => e.at > 0)].filter((e) => e.do === "mark").map((e) => e.name)), used = new Map();   // also what only comes later in its seconds
      const { scenes, ...whole } = shot ?? await readJson(join(film, "shot.json"));
      for (const [i, scene] of (scenes ?? [whole]).entries()) if (resolve(film, String(scene?.plate?.dir)) === at) for (const [k, key] of [...scene.keys ?? [], ...scene.cut ?? []].entries()) for (const name of new Set([key?.at, key?.focus])) if (typeof name === "string" && !marks.has(name)) used.set(name, [...(used.get(name) ?? []), { scene: i + 1, keyframe: k + 1 }]);
      const picture = async (p) => { const f = join(p, "proxy", "f00000.png"); return `film/${relative(film, f).split("/").map(encodeURIComponent).join("/")}?${(await stat(f)).mtimeMs}`; };
      const told = { plate, old: await picture(at), new: await picture(fresh), moves: Math.round(recipe.duration * (recipe.fps ?? 60)) > 1, gone: [...used].map(([name, where]) => ({ name, where })) };
      choice = { at, fresh, file, recipe, told };
      return { again: told };
    } catch (e) { await rm(fresh, { recursive: true, force: true }); throw e; }
    finally { busy = false; }
  }

  // The new plate takes the place of the old one, under its name, so the shot and its takes need no change. What
  // keyframes aim at and is gone stays where it was.
  async function choose(use) {
    if (!["new", "old"].includes(use)) throw fault(422, `choose "new" or "old"`);
    if (!choice) throw fault(409, "There is nothing to choose any more. Record the page again.");
    if (use === "old") return drop();
    const { at, fresh, file, recipe } = choice, old = `${fresh}.old`;
    choice = null;
    await keepMarks(at, fresh);
    while (!await inTurn(() => { if (rendering()) return false; renameSync(at, old); renameSync(fresh, at); return true; })) await wait(500);   // a render reads the pictures as it goes
    await Promise.all([rm(old, { recursive: true, force: true }), writeRecipe(file, { ...recipe, again: new Date().toISOString() })]);   // what is made of it from now on says so too, and is told apart from what was made before
    send("plate", { pages: (await plateNow()).pages });
    filming.start();   // its seconds, when it moves
  }

  // vars: the page's custom properties from now on, all of them. times: when each of its steps happens, if not when they do
  // now: where what was filmed is enough for that, no camera is needed. The shots that show the page keep the one they
  // have, so going back needs none either, and two takes can differ in it. Its seconds follow once a scene shows it (filming.mjs).
  async function vary({ plate, vars, times }, tell, signal) {
    const at = resolve(film, String(plate)), file = dirname(at) === plates && await recipeOf(film, at);
    if (!file) throw trouble("This page can’t be recorded again", "The studio doesn’t know how it was recorded. Add the page as a new scene instead.");
    if (!goodVars(vars)) throw trouble("The page can’t use that value", "Try another one.");
    const first = basename(at).replace(OTHER, ""), free = (n) => { try { mkdirSync(join(plates, `${first}@${n}`)); return `${first}@${n}`; } catch (e) { if (e.code !== "EEXIST") throw e; return free(n + 1); } };
    const called = free(2), fresh = join(plates, called), its = join(film, "capture", `${called}.capture.json`);
    try {
      const old = await readRecipe(file), recipe = { ...anew(old), vars, out: `../${PLATES}/${called}`, isolate: undefined }, keep = () => writeRecipe(its, recipe), { steps = [], duration } = recipe;
      if (times && (!Array.isArray(times) || times.length !== steps.length || !times.every((t) => typeof t === "number" && t >= 0 && t < duration))) throw fault(422, `"times" has one for each step, within its ${duration} s`);
      const does = steps.flatMap((s, i) => (s.do === "mark" ? [] : [{ from: times?.[i] ?? s.at, dur: s.dur ?? 0 }]));
      if (times && does.some((s, i) => i && s.from < does[i - 1].from + does[i - 1].dur)) throw fault(422, "what happens on a page keeps its order, so a click stays between what comes before and after it");
      const moved = steps.map((s, i) => ({ ...s, at: times?.[i] ?? s.at }));
      if (times && isDeepStrictEqual(old.vars ?? {}, vars) && await moveWithin(at, fresh, old, times)) {
        Object.assign(recipe, { now: old.now, steps: moved });
        await keep();
        return { page: await pageOf(film, { dir: `${PLATES}/${called}`, scale: recipe.scale ?? 2 }) };
      }
      await keep();
      tell({ say: "Recording the page again" });
      const url = await addressOf(recipe, signal);
      await answers(url);
      if (times) {   // run through first: what a click is meant for may not be there yet
        const went = await rerun({ ...recipe, url, steps: moved }, signal);
        recipe.steps = went.steps;
        await keep();
        await cp(went.plate, fresh, { recursive: true }).finally(() => rm(went.plate, { recursive: true, force: true }));
        await run(["engine/tools/proxies.mjs", film, fresh], { signal });
        signal.throwIfAborted();
      } else await oneOf(recipe, at, fresh, signal);
      await keepMarks(at, fresh);
      return { page: await pageOf(film, { dir: `${PLATES}/${called}`, scale: recipe.scale ?? 2 }) };
    } catch (e) { await Promise.all([rm(fresh, { recursive: true, force: true }), rm(its, { force: true })]); throw e; }
  }
  // Those that neither the shot nor a take shows go when the film is next opened, once a month has passed. Takes that can't
  // be read may show them.
  async function tidy() {
    const takes = join(film, "takes"), files = [join(film, "shot.json"), ...(await readdir(takes).catch((e) => { if (e.code !== "ENOENT") throw e; return []; })).filter((f) => f.endsWith(".json")).map((f) => join(takes, f))], used = (await Promise.all(files.map((f) => readFile(f, "utf8")))).join();
    for (const f of (await readdir(plates)).filter((f) => OTHER.test(f) && !used.includes(`"${PLATES}/${f}"`))) {
      const at = join(plates, f), its = join(film, "capture", `${f}.capture.json`);
      if ((await readJson(its).catch(() => null))?.vars && Date.now() - (await stat(at)).mtimeMs > KEPT) await Promise.all([at, its].map((p) => rm(p, { recursive: true, force: true })));
    }
  }
  return { now, start, choose, vary };
}
