// Changing the take that is open, making others of it, and opening one of those.
import { frameOf, framesOf, scenesOf } from "../../../engine/scenes.js";
import { checkName, fault } from "../film.mjs";
import { besides, change, number, onFrame, proposed, round, say, scene, sceneOf, take, takeOf, tool } from "./shared.mjs";

const CONTROLS = ` "controls" puts a section of your own into the person’s side panel, for what they will want to set by hand: {"name": "Card", "rows": [{"label": "Accent", "kind": "colour", "path": "page.--accent", "value": "#ff5a1f"}]}, 1 to 12 rows. Name each after what it changes, and don’t repeat a value the panel already has. Give it whole each time, and null to take it away. "path" is a number or a colour of the shot ("look.vignette", "plate.shadow.color"), of the keyframe at the playhead ("key.width"), or a CSS custom property of the filmed page ("page.--accent"), which is filmed again when they let go. Only for those give "value", what the page has now. Kinds: "slider" with min, max and maybe step and unit; "colour", as #rrggbb; "switch" with off and on, its two values; "choice" with options, 2 to 4 of {"label", "value"}, each label a word or two; "list", the same with 5 to 20; "text" for words of the page: "value" is the words alone, and the page gets them as a CSS string, to show with content: var(--name).`;

export const tools = [
  tool("change_shot", "Change the shot", "Changes the take that is open on the person’s screen, at once and as one step they can undo: its values, the order, names and number of its scenes, controls for the person, or the video’s title. It is not saved: that is theirs to do. When no page shows the video, it is saved into that take. What the person changed since you read the shot is kept. For one clear wish. When they want versions to compare, make takes instead.", {
    about: { type: "string", description: "Two to six words that say what is different. The person reads them on screen." }, change: { ...change, description: change.description + CONTROLS }, title: { type: "string", description: "A new title for the video, by itself or beside a change." } }, ["about"], false),
  tool("make_take", "Make a take", "Keeps a changed copy of the shot as a new take, which the person can open and compare with others. The one that is open stays as it is. For several versions, make several takes.", {
    about: { type: "string", description: "Two to four words that say what is different about it. The take itself is called by its number." }, change, take, scene,
    time: { ...number, description: "The moment its thumbnail shows, in seconds. Use one where it looks different, and the same one for takes to compare. Left out, it is the playhead." } }, ["about", "change"], false),
  tool("list_takes", "List the takes", "All takes of the video, newest first, and which one is open."),
  tool("open_take", "Open a take", "Puts another take on the person’s screen, where it is what you read and change from then on. The one that was open is saved first, with their edits, and they can go back to it. When you have made versions to compare, let them choose instead.", { take: { type: "integer", description: "Its number." } }, ["take"], false),
];

export function does(desk) {
  const { film, page, agent, takes, keep, title: call } = desk;
  async function changeIt(change, about, again = true) {
    const on = await page.ask("shot"), made = await proposed(desk, change, undefined, on);
    try { await page.ask("change", { shot: made.shot, from: on.shot, base: on.version, take: on.take, about }); }
    catch (e) { if (again && /changed/.test(e.message)) return changeIt(change, about, false); throw e; }   // the person was at it in that very moment
    if (made.stays.length) agent.seen.delete(film); else agent.seen.set(film, { take: on.take, shot: made.told });
    return { changed: true, saved: !!on.closed, ...besides(made) };
  }
  return {
    async change_shot({ about, change, title }) {
      if (typeof about !== "string" || !about.trim()) throw fault(422, "a change needs a few words about it");
      if (change === undefined && title === undefined) throw fault(422, `give a "change", a "title", or both`);
      if (title !== undefined) checkName(title);
      const done = change === undefined ? {} : await changeIt(change, about.trim().slice(0, 80));
      if (title !== undefined) await call(title);
      return say({ ...done, ...(title !== undefined && { title }) });
    },
    async make_take({ about, change, take: n, scene: which, time }) {
      if (typeof about !== "string" || !about.trim()) throw fault(422, "a take needs a few words about it");
      const on = await page.ask("shot"), made = await proposed(desk, change, n, on), { shot } = made, scene = sceneOf(which, shot, on), at = onFrame(time ?? on.time, scenesOf(shot)[scene]) / shot.fps;
      const { jpgs: [jpg] } = await page.ask("draw", { shot, scene, times: [at], small: true }), kept = await keep(shot, frameOf(shot, { scene, time: at }), jpg, about);
      return say({ take: kept.n, ...besides(made) });
    },
    async open_take({ take: n }) {
      const on = await page.ask("shot");
      if (n === on.take) return say(`Take ${n} is open already.`);
      await takeOf(desk, n);
      await page.ask("open", { n, shot: on.shot, base: on.version, take: on.take });
      if (await takes.open() !== n) throw fault(409, "it couldn’t be opened, because the video was changed in that moment. Read the shot, then try again");
      agent.seen.delete(film);
      return say({ open: n, next: "Read the shot before you change it." });
    },
    async list_takes() {
      const on = await page.ask("shot");
      return say((await takes.list()).map(({ n, name, about, circled, savedAt, shot: kept }) => ({ take: n, name, about, ...(n === on.take && { open: true, ...(on.edits?.length && { unsaved_changes: true }) }), circled, saved: savedAt, shot: n === on.take ? on.shot : kept })).map(({ shot, ...take }) => ({ ...take, ...(shot ? { length: round(framesOf(shot) / shot.fps), ...(shot.scenes && { scenes: shot.scenes.length }), keys: scenesOf(shot).reduce((sum, s) => sum + s.keys.length, 0) } : { broken: true }) })));
    },
  };
}
