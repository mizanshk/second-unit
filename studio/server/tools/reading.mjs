// Reading the shot and looking at it.
import { scenesOf } from "../../../engine/scenes.js";
import { elementsOf, fault, filmedWith, marksOf } from "../film.mjs";
import { shapeOf } from "../render.mjs";
import { notes } from "../notes.mjs";
import { besides, change, number, onFrame, proposed, round, say, scene, sceneOf, take, takeOf, tool } from "./shared.mjs";

const LOOKS = 4, MANY = 24, MOST = 150, WAIT = 40000;   // pictures in one answer, and small ones; elements in one answer; ms, less than an agent waits for an answer

export const tools = [
  tool("read_shot", "Read the shot", `The take that is open, as it is on the person’s screen, with edits they have not saved yet, or as it is saved when no page shows the video: its shape and scenes, the playhead, the selected key, what has changed since the last save, by the person or by you, the beats of its music, and the elements of each page with their boxes in page px, first those with a name of their own.
keys are moments the camera passes, t in seconds of the scene. at is what it aims at and focus what is sharp, each the name of an element or [x, y] in page px. width: how many page px the picture is wide, so a smaller one is closer. yaw: degrees to the side, below 0 from the left. pitch: degrees over the horizon, 0 level with what it aims at. roll: degrees clockwise. fstop: a lower one blurs more outside the focus. ease is about the move that starts at a key: smootherstep starts and stops gently, linear keeps one speed, pass goes through; [x1, y1, x2, y2] is a curve as in CSS. A hold is two keys with the same values. A key may leave values out; each runs on through the keys that have it.
The page stands like a picture on a wall. pageAngle on a scene leans it back, from 90, upright, to 0, flat on the ground, and the camera stays where it is in the room. With the page flat, pitch 90 looks straight down, 30 is a view across it, 10 is low along it, and yaw, -180 to 180, walks round it.
Shared by all scenes: lens (a longer focal flattens the page, a shorter one deepens it; shutter 180 looks like film), field, the background, and look (falloff, 0 to 1, darkens with the distance from the light, which suits a low view over a page that lies back).`, { take }),
  tool("see_picture", "See the picture", `Pictures of the shot through the lens, one for each time. Without times it shows the whole video at a glance, or the scene you name: small pictures, about one a second. With a change it shows the shot as it would be, and keeps nothing.`, { times: { type: "array", items: number, minItems: 1, maxItems: LOOKS, description: "Seconds into the shot." }, scene, change, take, wait: { type: "boolean", description: "Wait until the motion of a scene that was just filmed is there." } }),
];

export function does(desk) {
  const { film, page, agent, filming, signal } = desk;
  const motion = ({ done, total, failed }) => (failed ? `couldn’t be filmed: ${failed}` : total ? `is being filmed, ${done} of ${total} pictures so far` : "waits to be filmed");

  // What there is to know about each scene besides its values. One that films the page of an earlier scene points to it.
  async function about(shot) {
    const all = scenesOf(shot), box = (b) => ({ x: round(b.x, 0), y: round(b.y, 0), w: round(b.w, 0), h: round(b.h, 0) }), { music, fps } = shot, beat = 60 / music?.bpm;
    const most = Math.floor(MOST / new Set(all.map((s) => s.plate.dir)).size), left = await filming.left();
    let start = 0;
    return Promise.all(all.map(async (s, i) => {
      const { duration } = s, frames = Math.round(duration * fps), begins = start / fps, lead = music && music.start - (music.at ?? 0) + begins - music.firstBeat, first = Math.max(0, Math.ceil(lead / beat - 1e-6));   // lead: seconds from the first beat to the start of this scene
      start += frames;
      const beats = music?.bpm ? Array.from({ length: Math.min(500, Math.max(0, Math.floor((lead + duration) / beat + 1e-6) - first + 1)) }, (_, k) => Math.max(0, round((first + k) * beat - lead))).filter((t) => t + begins >= (music.at ?? 0) - 1e-3) : null;   // none before the song comes in
      const same = all.findIndex((other) => other.plate.dir === s.plate.dir), told = { frames, ...(left[s.plate.dir] && { motion: motion(left[s.plate.dir]) }), ...(beats && { music_beats: beats }) };
      if (same < i) return { ...told, elements: `the same page as scene ${same + 1}, with the same elements` };
      const { vars, steps = [] } = await filmedWith(film, s.plate), clicks = steps.filter((c) => c.do === "click").map((c) => ({ at: round(c.at - (s.plate.from ?? 0)), on: c.words })), marks = await marksOf(film, s), rest = (await elementsOf(film, s)).filter((e) => !e.group).slice(0, most);
      return { ...told, ...(vars && { page_values: vars }), ...(clicks.length && { clicks }), elements: Object.fromEntries(Object.entries(marks ?? {}).map(([name, b]) => [name, box(b)])), ...(rest.length && { also_on_the_page: rest.map((e) => ({ is: e.name, ...box(e) })) }) };
    }));
  }

  return {
    async read_shot({ take: n }) {
      const on = await page.ask("shot"), here = n === undefined || n === on.take, shot = here ? on.shot : await takeOf(desk, n);
      if (here) agent.seen.set(film, { take: on.take, shot });
      const scenes = await about(shot), waiting = (await notes(film).catch(() => [])).filter((note) => note.state === "waiting").length;
      return say({ video: on.film, take: n ?? on.take, ...(waiting && { notes_waiting: waiting }), shape: shapeOf(shot.size), ...(here && { open: true }), ...(here && (on.closed ? { on_screen: "no page shows the video, so this is as it was saved" } : { on_screen: true, ...(on.shot.scenes && { playhead_scene: (on.scene ?? 0) + 1 }), playhead: round(on.time), selected_key: on.key < 0 ? null : on.key + 1, changed_since_save: on.edits })),
        ...(shot.scenes ? { scenes: scenes.map((s, i) => ({ scene: i + 1, name: shot.scenes[i].name, ...s })) } : scenes[0]), shot });
    },
    async see_picture({ times, scene: which, change, take: n, wait }) {
      const glance = times === undefined;
      if (!glance && (!Array.isArray(times) || !times.length || times.length > LOOKS)) throw fault(422, `"times" is a list of 1 to ${LOOKS} times`);
      const on = await page.ask("shot"), made = change && await proposed(desk, change, n, on), shot = made ? made.shot : n === undefined || n === on.take ? on.shot : await takeOf(desk, n), all = scenesOf(shot);
      const list = glance && which === undefined ? all.map((_, i) => i) : [sceneOf(which, shot, on)], step = Math.max(1, list.reduce((sum, i) => sum + all[i].duration, 0) / MANY);
      const timesIn = ({ duration }) => { const many = Math.max(1, Math.floor(duration / step)); return Array.from({ length: many }, (_, k) => (k + 0.5) * duration / many); };
      const dirs = list.map((i) => all[i].plate.dir), left = await (wait === true ? filming.settled(dirs, signal, Date.now() + WAIT) : filming.left()), called = (i) => (shot.scenes ? `Scene ${i + 1}, at` : "At"), told = [];
      if (wait === true && dirs.some((dir) => left[dir] && !left[dir].failed)) return say(`Not all of it is there yet: ${list.filter((i) => left[all[i].plate.dir]).map((i) => `${shot.scenes ? `scene ${i + 1}` : "what moves on the page"} ${motion(left[all[i].plate.dir])}`).join("; ")}. Ask for the same again to go on waiting.`);
      for (const i of list) {
        const at = (glance ? timesIn(all[i]) : times).map((t) => onFrame(t, all[i]) / shot.fps), missing = left[all[i].plate.dir], { jpgs } = await page.ask("draw", { shot, scene: i, times: at, small: glance });
        if (missing) told.push(...say(`What moves ${glance && shot.scenes ? `in scene ${i + 1}` : "on this page"} ${motion(missing)}. So this shows it as it is at the start${missing.failed ? "" : `; "wait": true waits for the rest`}.`));
        told.push(...jpgs.flatMap((data, k) => [...say(`${called(i)} ${at[k].toFixed(2)} s:`), { type: "image", data, mimeType: "image/jpeg" }]));
      }
      return [...(made?.stays.length ? say(besides(made)) : []), ...told];
    },
  };
}
