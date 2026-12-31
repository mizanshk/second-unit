// The song under the film, and the file it is rendered to.
import { scenesOf } from "../../../engine/scenes.js";
import { fault } from "../film.mjs";
import { renderTake } from "../render.mjs";
import { say, tool } from "./shared.mjs";

const EVERY = 500;   // ms between two looks at how far a render is
const seconds = (description) => ({ type: "number", minimum: 0, description });
const SONG = { start: "start", at: "at", volume: "volume", fade_in: "fadeIn", fade_out: "fadeOut" };   // as a tool calls them, and as the shot does

export const tools = [
  tool("set_song", "Set the song", "Puts a song from this computer under the open take (the person sees it as the Score), or takes the song away, as one step the person can undo. The file is copied into the video. Left alone, it plays from its start for the whole video with a short fade out, and renders bring it to an even loudness. To change only how the song plays, change \"music\" with change_shot.", {
    path: { type: "string", description: "The song’s whole path, from / or ~: mp3, m4a, wav, aiff, flac or ogg." }, start: seconds("Seconds into the song where it begins to play."), at: seconds("Seconds into the video where it comes in."),
    volume: { type: "number", minimum: 0, maximum: 1 }, fade_in: seconds("Seconds."), fade_out: seconds("Seconds."), remove: { type: "boolean", description: "true takes the song away. Give nothing else then." } }, [], false),
  tool("render", "Render the video", "Renders the open take to a file, with the person’s unsaved edits when a page shows the video, and answers when the file is finished and checked. It can take minutes.", {
    kind: { type: "string", enum: ["low", "medium", "high"], description: "low: small and quick, to judge timing. medium: 1080p, to post. high: 4K, slow. Left out, it is the one the person chose in the settings, or medium." },
    score: { type: "boolean", description: "false leaves the song out of this file. It stays in the video." },
    tag: { type: "boolean", description: "Whether the last 1.5 seconds have a small “Made with Second Unit” tag in the corner. Left out, it is what the person chose, or true. A still never has it." },
    frame: { type: "integer", minimum: 0, description: "One still picture instead of the video: this frame, counted from 0 through the whole video." } }, [], false),
];

export function does({ film, page, takes, agent, music, render, filming, progress, signal }) {
  async function setSong({ path, remove, ...given }, again = true) {
    const on = await page.ask("shot"), { music: had, ...without } = on.shot;
    if (remove && !had) throw fault(422, "the video has no song");
    const song = remove ? undefined : await music.choose(path, Object.fromEntries(Object.entries(given).map(([name, v]) => [SONG[name] ?? name, v])), had);
    const length = (on.shot.scenes ?? [on.shot]).reduce((sum, s) => sum + s.duration, 0);
    if (song?.at >= length) throw fault(422, `the video is ${length} s long, so the song can’t come in at ${song.at} s`);
    const shot = { ...without, ...(song && { music: song }) };
    try { await page.ask("change", { shot, from: on.shot, base: on.version, take: on.take, about: remove ? "Song removed" : "New song" }); }
    catch (e) { if (again && /changed/.test(e.message)) return setSong({ path, remove, ...given }, false); throw e; }   // the person was at it in that very moment
    const seen = agent.seen.get(film);
    if (seen?.take === on.take) { const { music: _, ...rest } = seen.shot; agent.seen.set(film, { take: on.take, shot: { ...rest, ...(song && { music: song }) } }); }   // its own change is not the person's
    return { changed: true, saved: !!on.closed, ...(song && { music: song }) };
  }
  const soFar = ({ kind, done, total, left }) => `${kind}, ${done} of ${total} frames done${left === null ? "" : `, about ${Math.max(1, Math.round(left / 1000))} s left`}`;

  return {
    async set_song(given) {
      if (!given.remove === !given.path) throw fault(422, `give the "path" of a song, or "remove": true`);
      if (given.remove && Object.keys(given).length > 1) throw fault(422, `"remove" goes alone`);
      return say(await setSong(given));
    },
    async render({ kind, frame, score, tag }) {
      const pages = scenesOf((await page.ask("shot")).shot).map((s) => s.plate.dir), still = await filming.settled(pages, signal);   // a scene that was just filmed has only its first picture yet
      const { shot } = await page.ask("shot"), busy = () => { const now = render.now(); return now && fault(409, `a render is already running: ${soFar(now)}. Call render again when it is done`); };
      if (busy()) throw busy();
      signal.throwIfAborted();
      const { done } = await renderTake(render, film, takes, { kind, frame, score, tag, shot }).catch((e) => { throw busy() ?? e; });
      let told = -1;
      const look = setInterval(() => { const now = render.now(); if (now && now.done > told) progress?.(told = now.done, now.total, soFar(now)); }, EVERY), stop = () => render.cancel();   // whoever asked is gone
      signal.addEventListener("abort", stop);
      if (signal.aborted) stop();
      const end = await done.finally(() => { clearInterval(look); signal.removeEventListener("abort", stop); });
      if (end.error) throw fault(500, `the render failed: ${end.error}`);
      if (end.cancelled) throw fault(409, "the render was cancelled, so there is no file");
      const { path, width, height, bytes } = end;
      return say({ file: path, kind: end.kind, width, height, ...(end.seconds !== null && { seconds: end.seconds }), bytes, ...(Object.keys(still).length && { note: Object.entries(still).map(([dir, { failed }]) => `Nothing moves in scene ${pages.indexOf(dir) + 1}, because it couldn’t be filmed: ${failed}`).join(". ") }), next: `Tell the person where the file is, with its whole path.${end.tag ? " Tell them too that its last 1.5 seconds have a small “Made with Second Unit” tag in the corner, and that you can leave it out." : ""}` });
    },
  };
}
