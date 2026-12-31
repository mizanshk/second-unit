// Notes: what a person wants changed, said while pointing at it. They are kept in the film's notes.json and come from the
// studio's page; an agent answers them through the functions the agent's tools use (tools/notes.mjs):
//
//   notes(film)                          all of them, oldest first
//   takeNotes(film, { sent, unfinished, id })   those no agent has got yet, at once. unfinished: also those one has got and
//                                        not finished. id: only this one, unless it is done. `sent` tells whether they got
//                                        there: only then do they count as seen, else they still wait for the next one to ask
//   waitForNotes(film, { agent, signal, sent, most })   the same once there are any and nothing more came for 5 seconds, or
//                                        none after `most` ms. While it waits, `agent` is listening
//   answerNote(film, id, { state, text })   working, done, declined or question, with the agent's words if it has any
//   gone(agent)                          its program has ended
//
// { id, made, sent, at, scene, sceneName?, time, filmed?, until?, take?, takeNumber?, things, camera, words, state, cleared?, answers: [{ by, text, made }] }
// at, until: seconds of the film; time: seconds into the scene, which counts from 1; filmed:
// the same moment in what was filmed of the page, which it stays with when the scene is cut. sent: when the person last said
// something about it. things: [{ words, html?, component?, x, y, w, h, area?, inside? }], boxes in page px.
import { EventEmitter } from "node:events";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fault, plainly, put } from "./film.mjs";

const QUIET = 5000, AGAIN = 20000, ANSWERED = ["declined", "question"], STATES = ["working", "done", ...ANSWERED];   // ms without another note until they are handed over; ms an agent that got an answer has to ask again before it no longer counts as listening
const films = new Map();   // by folder: whoever asks for a film's notes in this process gets the same ones

function notesOf(film) {
  if (films.has(film)) return films.get(film);
  const file = join(film, "notes.json"), told = new EventEmitter().setMaxListeners(0), removed = new Map();   // removed: kept until the studio stops, so that it can be undone
  const going = new Set(), ears = new Map();   // the notes on their way to an agent; who listens, and the call each of them waits with
  let last = Promise.resolve();
  async function read() {
    const text = await readFile(file, "utf8").catch((e) => { if (e.code === "ENOENT") return null; throw fault(500, `this video’s annotations can’t be read: ${plainly(e)}`); });   // not taken for none: the next change would write over them
    if (text === null) return { last: 0, notes: [] };
    try { const kept = JSON.parse(text); if (Array.isArray(kept.notes)) return kept; } catch { /* said below */ }
    throw fault(500, "this video’s annotations can’t be read. Ask your agent to look at notes.json");
  }
  // One change after the other, and the file is only ever a whole one.
  const change = (f) => {
    const mine = last.then(async () => {
      const kept = await read(), answer = await f(kept);
      await put(file, `${JSON.stringify(kept, null, 2)}\n`);
      told.emit("change", kept.notes); told.emit("look");
      return answer;
    });
    last = mine.catch(() => {});
    return mine;
  };
  const one = ({ notes }, id) => notes.find((n) => n.id === id) ?? (() => { throw fault(404, `there is no note ${id}`); })();
  const deaf = (agent, call = ears.get(agent)) => { if (call && ears.get(agent) === call) { clearTimeout(call.late); ears.delete(agent); told.emit("listening", ears.size > 0); } };
  const it = { read, change, one, told, removed, going, ears, deaf };
  films.set(film, it);
  return it;
}

// ---------- for the agent's tools ----------
export const notes = async (film) => (await notesOf(film).read()).notes;

const REACHED = Promise.resolve(true);
// They are on their way from here on, so that two agents never get the same one.
function hand(film, found, sent) {
  const { change, told, going } = notesOf(film);
  for (const { id } of found) going.add(id);
  if (found.length) sent.then(async (ok) => {
    if (ok) await change((kept) => { for (const { id, sent } of found) { const n = kept.notes.find((n) => n.id === id); if (n) { n.got = sent; if (n.sent === sent && !ANSWERED.includes(n.state)) n.state = "seen"; } } }).catch(() => {});   // what the person has added since still waits
    for (const { id } of found) going.delete(id);
    told.emit("look");
  });
  return found.sort((a, b) => (a.sent < b.sent ? -1 : 1));
}
const free = async (film, states = ["waiting"]) => { const all = await notes(film), { going } = notesOf(film); return all.filter((n) => states.includes(n.state) && !going.has(n.id)); };

export const takeNotes = async (film, { sent = REACHED, unfinished, id } = {}) => hand(film, (await free(film, unfinished || id ? ["waiting", "seen", "working", ...(id ? ANSWERED : [])] : undefined)).filter((n) => !id || n.id === id), sent);

export async function waitForNotes(film, { agent = {}, signal, sent = REACHED, most = Infinity } = {}) {
  const { told, ears, deaf } = notesOf(film), end = Date.now() + most, call = { newer: new AbortController() }, over = AbortSignal.any([call.newer.signal, ...(signal ? [signal] : [])]);
  const before = ears.get(agent);
  clearTimeout(before?.late); before?.newer.abort(fault(409, "a newer call listens in place of this one"));   // whoever asks again has given up on the older call
  ears.set(agent, call); told.emit("listening", true);
  sent.then((ok) => { if (!ok) deaf(agent, call); else if (ears.get(agent) === call) call.late = setTimeout(deaf, AGAIN, agent, call); });
  for (;;) {
    let more, timer;
    const heard = new Promise((ok) => { more = ok; told.once("look", ok); over.addEventListener("abort", ok, { once: true }); });   // before looking, so that nothing falls in between
    const found = await free(film), left = found.length ? QUIET - (Date.now() - Math.max(...found.map((n) => Date.parse(n.sent)))) : end - Date.now();
    if (left > 0 && !over.aborted) await Promise.race([heard, ...(left < Infinity ? [new Promise((ok) => { timer = setTimeout(ok, left); })] : [])]);
    clearTimeout(timer); told.off("look", more); over.removeEventListener("abort", more);
    over.throwIfAborted();
    if (left <= 0) return hand(film, found, sent);
  }
}
export const gone = (agent) => { for (const { deaf } of films.values()) deaf(agent); };

export const answerNote = (film, id, { state, text } = {}) => {
  const { change, one } = notesOf(film), words = fits(tidy(text));
  if (!STATES.includes(state)) throw fault(422, `"state" is one of ${STATES.join(", ")}`);
  if (state === "question" && !words) throw fault(422, "a question needs its words");
  return change((kept) => {
    const note = one(kept, id);
    if (words) note.answers.push({ by: "agent", text: words, made: new Date().toISOString() });
    if (state === "question" || state === "declined") delete note.cleared;
    if (!(note.got && note.sent > note.got)) note.state = state;   // something was added since an agent got it: that still waits
    return structuredClone(note);
  });
};

// ---------- for the studio's page ----------
const tidy = (text) => (typeof text === "string" ? text.trim() : ""), number = (v) => typeof v === "number" && Number.isFinite(v);
const MOST = 4000;   // letters
const fits = (words) => { if (words.length > MOST) throw fault(422, `only ${MOST} characters fit, and it has ${words.length}`); return words; };
const said = (text) => fits(tidy(text)) || (() => { throw fault(422, "a note needs words"); })();
const pick = (from, names) => Object.fromEntries(names.filter((k) => from?.[k] !== undefined).map((k) => [k, from[k]]));

export const onNotes = (film, f) => { notesOf(film).told.on("change", f); };
export const onListening = (film, f) => { notesOf(film).told.on("listening", f); }, isListening = (film) => notesOf(film).ears.size > 0;
export const addNote = (film, note) => {
  const words = said(note?.words);
  if (!["at", "scene", "time"].every((k) => number(note[k])) || !Array.isArray(note.things) || !note.things.every((t) => tidy(t?.words) && ["x", "y", "w", "h"].every((k) => number(t[k])))) throw fault(422, "the note doesn’t say what it is about");
  return notesOf(film).change((kept) => {
    const now = new Date().toISOString(), id = ++kept.last;
    kept.notes.push({ id, made: now, sent: now, ...pick(note, ["at", "scene", "sceneName", "time", "filmed", "until", "take", "takeNumber"]), things: note.things.map((t) => pick(t, ["words", "html", "component", "x", "y", "w", "h", "area", "inside"])), camera: note.camera, words, state: "waiting", answers: [] });
    return { id };
  });
};
// Another word of the person: the answer to what an agent asked or declined, or else the note itself, in new words. The page
// says which, as the agent may have gone on while it was written.
export const sayMore = (film, id, text, answer) => {
  const { change, one } = notesOf(film), words = said(text);
  return change((kept) => {
    const note = one(kept, id), sent = new Date().toISOString();
    if (answer ?? (note.state === "question" || note.state === "declined")) note.answers.push({ by: "person", text: words, made: sent }); else note.words = words;
    Object.assign(note, { sent, state: "waiting" });
  });
};
// cleared: the person has handed it over and wants it out of the picture. An agent still gets it, and one that asks brings it back.
export const clearNotes = (film, ids, on) => notesOf(film).change((kept) => { for (const n of kept.notes) if (ids.includes(n.id)) { if (on) n.cleared = true; else delete n.cleared; } });
export const removeNotes = (film, ids) => { const { change, removed } = notesOf(film); return change((kept) => { for (const n of kept.notes) if (ids.includes(n.id)) removed.set(n.id, n); kept.notes = kept.notes.filter((n) => !ids.includes(n.id)); }); };
export const restoreNotes = (film, ids) => { const { change, removed } = notesOf(film); return change((kept) => { for (const id of ids) if (removed.has(id)) { kept.notes.push(removed.get(id)); removed.delete(id); } kept.notes.sort((a, b) => a.id - b.id); }); };
