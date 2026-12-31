// Opening a film, and making one of a page or a folder.
import { sep } from "node:path";
import { belongTo, fault, isFirstTake, short, titleOf } from "../film.mjs";
import { addressIn, HOW, say, tool } from "./shared.mjs";

export const filmless = ["open_video"];
export const tools = [
  tool("open_video", "Open a video", `Everything else works on the video opened here, and the next session in this project finds it again. Without anything it opens the video this project was on last, or tells which videos there are. It gives the address of the video’s page, for the person to watch and change it.`, {
    source: { type: "string", description: `Makes a new video of this: a web address, also one on this computer such as localhost:3000, or a folder with a site in it, "." for this project. A site you have started yourself is just as good as a folder: give its address.` },
    name: { type: "string", description: "The video to open, by its name. With a source: what to call the new one." },
    run: { type: "string", description: "Only when an answer asked for it and the person said yes: the script that may be run to start the site." } }, [], false, "opens"),
];

const SHOW = "Open the address in this app’s own browser pane if you have a tool for that, else give the person the link.", OTHERS = 12;
const FIRST = `Show the person "page_for_a_new_video" before you begin: it says how far the video is, and goes on to it. ${SHOW} Then call open_video with a "source".`;

export function does({ studio, agent, project, last, signal }) {
  const brief = (films) => films.slice(0, OTHERS).map((f) => ({ name: f.folder, title: f.name, changed: new Date(f.changed).toISOString() }));
  const ours = (films) => films.filter((f) => project && f.project && (f.project === project || f.project.startsWith(project + sep)));   // a site may lie in a folder of the project

  async function made(source, name, run) {
    const at = addressIn(project, source, "source"), asked = `${run} ${at}`;
    const { film, ask } = await studio.make({ address: at, called: name, run: agent.asked.has(asked) ? run : undefined, agent: true }, () => {}, signal, agent);
    if (!ask) { if (project) await belongTo(film, project); return film; }
    agent.asked.add(`${ask.script} ${at}`);
    return say(`Nothing was made yet, because this site isn’t running: ${HOW(ask, short(at))}. The easy way: start the site yourself, in the background, and call open_video with the address it prints as the source. Only if you can’t${ask.first ? ", and once the packages are there" : ""}: Ask the person whether the studio may run "${ask.command}". If they say yes, call open_video again with the same source and "run": "${ask.script}".`);
  }
  return {
    async open_video({ source, name, run }) {
      for (const [what, v] of Object.entries({ source, name, run })) if (v !== undefined && typeof v !== "string") throw fault(422, `"${what}" is text`);
      if (source !== undefined) { const film = await made(source, name, run); return typeof film === "string" ? opened(film, true) : film; }
      const films = await studio.list(), wanted = name ?? last;
      const found = films.find((f) => f.folder === wanted) ?? (name && films.find((f, _, all) => f.name.toLowerCase() === name.trim().toLowerCase() && all.filter((g) => g.name === f.name).length === 1));
      if (found) return opened(studio.folderOf(found.folder), false, ours(films).filter((f) => f !== found), !name);
      if (name) throw fault(404, `there is no video called "${name}". ${films.length ? `There are: ${films.slice(0, OTHERS).map((f) => f.folder).join(", ")}` : `Make one with a "source"`}`);
      const here = ours(films), rest = films.filter((f) => !here.includes(f));
      return say({ video: null, videos_of_this_project: brief(here), other_videos: brief(rest), page_for_a_new_video: studio.waiting(agent), next: `Open one by its name. Or make a new one. ${FIRST}` });
    },
  };
  async function opened(film, fresh, others = [], asked = false) {   // asked: the agent wanted to know what there is
    const name = studio.nameOf(film), trial = !fresh && await isFirstTake(film).catch(() => false), shown = studio.shown(film) || (fresh && studio.waited(agent));   // a page that waited for it goes on to it by itself
    return { content: say({ video: name, title: titleOf(film), address: studio.address(film), ...(others.length && { others_of_this_project: brief(others).map((f) => f.name) }), ...(asked && { page_for_a_new_video: studio.waiting(agent) }),
      next: `${shown ? "A page shows it already." : SHOW} ${fresh ? `It has one scene, the page as it opens. Look at the other screens with look_at_page and film them with film_scene, which can also film this one anew ("replace": 1).` : trial ? `The person made it from the terminal, as a first take to try the controls on: one scene, the page as it opens, with a ready-made move. When they ask for a video, it is still to be made. Look at the screens with look_at_page and film them here with film_scene, the first one in place of this scene ("replace": 1).` : `read_shot tells what is in it.${asked ? ` If the person wants a new video instead: ${FIRST}` : ""}`}` }), _meta: { film: name } };
  }
}
