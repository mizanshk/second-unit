// The shot's song: bringing one in, taking it out, what the server found out about it, and where its beats fall.
import type { AnyShot } from "../../../engine/film.js";
import { api, asAdded, edit, getState, isDragging, lengthOf, sentence, set, settle, songIn, subscribe, undo, type Heard } from "../store";
import { dismiss, toast } from "../Toasts";

const asked = new Map<string, Promise<void>>();
// What the server knows of a song. It also looks again: a song that was missing may be back, one that was there gone, and
// one may have been written again under its old name.
export function find(file = getState().shot?.music?.file): Promise<void> {
  if (!file || getState().status !== "ready") return Promise.resolve();
  if (!asked.has(file)) asked.set(file, look(file).catch(() => {}).finally(() => asked.delete(file)));   // the studio has stopped, and says so itself
  return asked.get(file)!;
}
async function look(file: string) {
  const of = `file=${encodeURIComponent(file)}`, tell = (heard: Heard) => set({ songs: { ...getState().songs, [file]: heard } });
  for (;;) {   // until what is known is about the file as it is now
    const old = getState().songs[file];
    if (old && !("problem" in old)) {
      const { written } = await api("GET", `music/written?${of}`);
      if (written === old.written) return;
      if (written) tell({ ...old, written });   // it is heard at once, before it has been read through
    }
    const { problem, missing, duration, bpm, firstBeat, rate, peaks, mtimeMs } = await api("GET", `music/about?${of}`);
    if (problem) return tell({ problem: sentence(problem), missing });
    tell({ duration, bpm, firstBeat, rate, peaks: Uint8Array.from(atob(peaks), (c) => c.charCodeAt(0)), written: mtimeMs });
  }
}

// ---------- in and out ----------
export const KINDS = [".mp3", ".m4a", ".wav", ".aiff", ".aif", ".flac", ".ogg"];
const MOST = 100e6;
const isKind = (file: File) => KINDS.some((k) => file.name.toLowerCase().endsWith(k));
const refuse = (text: string) => toast({ id: "music", text, error: true });

export async function addSong(file: File) {
  if (getState().adding || getState().status !== "ready") return;
  if (!isKind(file)) return refuse("That file can’t be used. Choose an MP3, M4A, WAV, AIFF, FLAC or OGG file.");
  if (file.size > MOST) return refuse("That score is larger than 100 MB. Choose a smaller file.");
  dismiss("music");
  set({ adding: file.name });
  try {
    const { file: name } = await api("POST", `music?name=${encodeURIComponent(file.name)}`, file);
    await asked.get(name);   // a question from before the file was there gets an old answer
    await find(name);
    const heard = getState().songs[name];
    if (!heard || "problem" in heard) throw new Error(heard?.problem ?? "The studio has stopped");
    while (isDragging()) await new Promise((ok) => setTimeout(ok, 100));   // so it is a step of its own to undo
    settle();
    const { music } = getState().shot;
    edit(["music"], { ...asAdded(name, heard), ...(music && { volume: music.volume, fadeOut: music.fadeOut, ...(music.fadeIn && { fadeIn: music.fadeIn }), ...(music.at && { at: music.at }) }) });
    if (heard.bpm === null) toast({ id: "beat", text: "Couldn’t find a beat. Set the tempo in the side panel.", ms: 6000 });
  } catch (e) { refuse(`Couldn’t add the score. ${sentence((e as Error).message)}`); } finally { set({ adding: null }); }
}
export function removeSong() {
  settle();
  const { music } = getState().shot;
  edit(["music"], undefined);
  const after = getState().whole;
  toast({ id: "music", text: "Score removed", undo: () => {
    if (getState().whole === after) undo(); else if (!getState().shot.music) edit(["music"], music);   // other edits came later: keep them
  } });
}

// A song can be dropped anywhere on the window.
export function followSongs() {
  const files = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
  const over = (dropping: boolean) => { if (dropping !== getState().dropping) set({ dropping }); };
  window.addEventListener("dragover", (e) => { if (files(e)) { e.preventDefault(); e.dataTransfer!.dropEffect = "copy"; over(getState().status === "ready"); } });
  window.addEventListener("dragleave", (e) => { if (!e.relatedTarget) over(false); });
  window.addEventListener("drop", (e) => {
    if (!files(e)) return;
    e.preventDefault(); over(false);
    const all = [...e.dataTransfer!.files], file = all.find(isKind) ?? all[0];
    if (file) addSong(file);
  });
  window.addEventListener("focus", () => find());
  subscribe((s, before) => {
    if (s.status !== "ready" || !s.shot.music) return;
    if ((!s.songs[s.shot.music.file] && (s.whole !== before.whole || before.status !== "ready")) || (before.away && !s.away)) find();
  });
}

// ---------- beats ----------
export const light = (beat: number | null) => { if (beat !== getState().beat) set({ beat }); };
// The beat closest to a moment of the film, in seconds of the song, or null.
export function beatNear(whole: AnyShot, time: number): number | null {
  const song = songIn(getState()), { music } = whole;
  if (!song || !music?.bpm) return null;
  const { bpm, firstBeat, at = 0 } = music, zero = music.start - at, beat = firstBeat + Math.round((zero + time - firstBeat) * bpm / 60) * 60 / bpm;   // zero: where in the song the film begins
  return beat >= -1e-6 && beat <= song.duration && beat - zero >= at - 1e-6 && beat - zero <= lengthOf(whole) + 1e-6 ? beat : null;
}
