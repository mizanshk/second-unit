// One film's API and its files. Which film a request is about, and whether it may ask at all, films.mjs has settled before.
import { existsSync, readFileSync, watch } from "node:fs";
import { mkdir, readFile, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { turned } from "../../engine/cursor.js";
import { placed } from "../../engine/cut.js";
import { broughtOver, framesOf, scenesOf } from "../../engine/scenes.js";
import { agains } from "./again.mjs";
import { backgroundsOf } from "./background.mjs";
import { drawn } from "./drawn.mjs";
import { filmings } from "./filming.mjs";
import { fault, formatShot, isFilmed, marksOf, mouseIn, nameFilm, plainly, platesOf, problemIn, put, readFilm, shown, titleOf, versionOf, writeShot } from "./film.mjs";
import { pageOf } from "./mcp.mjs";
import { musicOf } from "./music.mjs";
import { addNote, clearNotes, isListening, notes, onListening, onNotes, removeNotes, restoreNotes, sayMore } from "./notes.mjs";
import { renders, renderTake } from "./render.mjs";
import { PORT } from "./running.mjs";
import { fileIn, pour } from "./serve.mjs";
import { picture, takesOf } from "./takes.mjs";
import { INSTALLED, ROOT } from "./where.mjs";

const TYPES = { ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif" };
const MOST = 8e6;   // bytes in a request

export const json = (res, status, body) => res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
export async function body(req) {
  const parts = [];
  let size = 0;
  for await (const c of req) { if ((size += c.length) > MOST) throw fault(413, "too much data"); parts.push(c); }
  try { return JSON.parse(Buffer.concat(parts)); } catch { throw fault(400, "not JSON"); }
}
// Answers line by line, as the work goes on. When the page goes away or lets go of it, so does everything begun for it.
export async function telling(req, res, work, failed) {
  const asked = await body(req), over = new AbortController();
  res.writeHead(200, { "content-type": "application/x-ndjson", "cache-control": "no-store" });
  res.on("close", () => over.abort());
  const tell = (line) => { if (!res.destroyed) res.write(`${JSON.stringify(line)}\n`); };
  try { tell(await work(asked, tell, over.signal)); } catch (e) { tell({ trouble: e.trouble ?? { title: failed, detail: e.message } }); }
  res.end();
}

export function filmApi(film, port, opened, command = INSTALLED ? "npx second-unit" : `npm run studio -- ${shown(film)}${port === PORT ? "" : ` --port ${port}`}`) {   // opened: hears that a page has come or gone
  const listeners = new Set();
  let making = 0;   // pages on their way in
  const during = (f) => async (...ask) => { making++; try { return await f(...ask); } finally { making--; } };
  let known = null;   // shot.json as this server last read or wrote it

  const tell = (res, event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  const send = (event, data) => { for (const res of listeners) tell(res, event, data); };
  const render = renders(film, send), takes = takesOf(film);

  const shotText = () => readFile(join(film, "shot.json"), "utf8").catch(() => null);
  // What a text of shot.json holds: its version, the take it belongs to, and the shot or why it can't be used.
  async function contents(text) {
    const { missing, shot } = await readFilm(film), later = ["unready", "unfilmed"].includes(missing?.kind);
    if (later) { clearTimeout(waits); waits = setTimeout(() => inTurn(() => changed(true)), 1000).unref(); }
    return { version: versionOf(text), take: await takes.open(text), ...(missing ? { problem: missing.detail, later } : { shot }) };
  }
  let waits;   // a page whose pictures are still being made is looked for again and again, as long as the film is on screen somewhere
  // Why there is no shot to read. An agent also hears what it can run about it.
  async function unread(problem) {
    const { missing } = await readFilm(film), { commands = [], why } = missing ?? {};
    return Object.assign(fault(409, problem), why ? { agent: why } : commands.length && { agent: `${problem}. Run this in ${ROOT}, then go on: ${commands.join(" && ")}` });
  }
  const openNow = async () => takes.open(known ?? await shotText()), listed = async () => takes.list(known ?? await shotText());
  // Someone else's change while the studio runs is one to the take that was open. Whoever notices it first tells every page.
  async function lookAgain() {
    const text = await shotText(), was = known;
    if (text === null || text === was) return known;
    if (was !== null) await takes.hold(was);
    known = text;
    if (was !== null) send("shot", await contents(text));
    return text;
  }
  async function changed(waited) {
    const was = known, text = await lookAgain();
    if (text !== was || !waited || !listeners.size) return;
    const now = await contents(text);
    if (!now.later) send("shot", now);
  }

  // Whatever touches the shot or the takes waits its turn, so two saves can't both find the version they were based on,
  // and two changes to a take can't undo each other.
  let last = Promise.resolve();
  const inTurn = (f) => { const mine = last.then(f); last = mine.catch(() => {}); return mine; };
  const music = musicOf(film, inTurn), backgrounds = backgroundsOf(film, inTurn), filming = filmings(film, { send, inTurn, rendering: () => !!render.now(), plateNow: () => readFilm(film) });
  const again = agains(film, { send, inTurn, rendering: () => !!render.now(), plateNow: () => readFilm(film), filming });
  const still = join(film, "public", "still.jpg"), at = async (path) => (await stat(path).catch(() => null))?.mtimeMs ?? 0;   // the film's picture in the list of videos
  const savedPicture = async () => (await at(still) > await at(join(film, "shot.json")) ? readFile(still, "base64").catch(() => null) : null);
  // What a page needs to open the film.
  async function opening() {
    const text = await lookAgain(), read = await readFilm(film);
    if (read.missing) return read;
    const take = await takes.open(text), own = await at(join(film, "takes", `${take}.jpg`)), drawn = await at(still);
    return { ...read, folder: film, command, version: versionOf(text), take, takes: await takes.list(text), pictured: drawn > await at(join(film, "shot.json")), seen: own ? `takes/${take}.jpg?${own}` : drawn ? `public/still.jpg?${drawn}` : null };
  }

  const keep = (shot, frame, jpg, about) => inTurn(async () => { await goodShot(shot); await takes.hold(known ?? await shotText()); const made = await takes.add(shot, frame, jpg, { about }); send("takes", await listed()); return made; });
  // What an agent asks of the page, answered without one: the open take as it is saved, a change that saves it, another take
  // that is opened, and the renderer's pictures.
  const page = pageOf(listeners, tell, {
    async shot() {
      const { problem, ...there } = await inTurn(async () => contents(await lookAgain()));
      if (problem) throw await unread(problem);
      return { film: titleOf(film), ...there, scene: 0, time: 0, closed: true };
    },
    change: async ({ shot, base, take }) => { await saveClosed({ shot, base, take }); return { shot }; },
    open: ({ n, shot, base, take }) => saveClosed({ shot, base, take, to: n }),
    draw: (asked) => drawn(film, asked),
    async scene({ scene, page, where }) {
      const { shot, version, take } = await this.shot(), marks = Object.fromEntries(await Promise.all(scenesOf(shot).map(async (s) => [s.plate.dir, await marksOf(film, s)])));
      const made = placed(shot, scene, where, (dir) => (dir === page.plate ? page.marks : marks[dir]) ?? {});
      if (!made) throw fault(409, "the scene to replace is not there any more. Read the shot again");
      await saveClosed({ shot: made.film, base: version, take });
      return { shot: made.film, at: made.at };
    },
    async other({ from, page }) {
      const { shot, version, take } = await this.shot(), { plate } = scenesOf(shot).find((s) => s.plate.dir === from) ?? {};
      if (!plate) throw fault(409, "that page is not in the video any more. Read the shot again");
      await saveClosed({ shot: turned(shot, from, page, await mouseIn(film, plate)), base: version, take });
      return {};
    },
  });
  let adding = Promise.resolve();   // scenes that an agent films come one after the other, in the order it asked for them
  // Scenes that agents have asked for and that are not in the film yet, so the page can say so.
  const asked = new Set(), coming = () => asked.size ? { scenes: asked.size, again: asked.size === 1 ? [...asked][0].again : null } : null, say = () => send("coming", coming());
  const expect = () => {
    const one = { again: null };
    asked.add(one); say();
    return { again: (name) => { one.again = name; say(); }, last: () => asked.size === 1, over: () => { asked.delete(one); say(); } };
  };
  const oneByOne = (f) => { const mine = adding.then(f); adding = mine.catch(() => {}); return mine; };
  async function saveClosed({ shot, take, ...how }) {   // its thumbnail keeps showing the moment it did
    const { frame: was = 0 } = await takes.read(take).catch(() => ({})), frame = Math.min(was, framesOf(shot) - 1), { jpgs: [jpg] } = await drawn(film, { shot, frames: [frame], small: true });
    const done = await inTurn(() => saveShot({ take, shot, frame, jpg, ...how }));
    if (!done.saved) throw fault(409, "the shot was changed a moment ago. Read it again");
    return done;
  }
  const title = async (name) => { await nameFilm(film, name); send("title", titleOf(film)); };

  onNotes(film, (list) => send("notes", list)); onListening(film, (on) => send("listening", on));

  // What is on screen goes into the open take and into shot.json, which hold the same. With `to` another take is opened
  // after that, or "new": a copy of what is on screen, and the one it comes from stays as it was saved. Nothing of it happens when the page has not seen what is there now. The
  // answer is that, and edits the page has become a take of their own. Only while shot.json can't be read, as when someone
  // is still writing it, the page asks first, unless it is leaving.
  async function saveShot(asked) {
    const { take, frame, jpg, base, by, to, edited, leaving } = asked, shot = await goodShot(asked.shot);
    const text = await shotText(), before = known;
    if (text !== null && (versionOf(text) !== base || await takes.open(text) !== take)) {
      const there = await contents(text);
      if (!edited || !(there.shot || leaving) || isDeepStrictEqual(there.shot, JSON.parse(formatShot(shot)))) return { saved: false, ...there };
      await takes.hold(known ?? text);
      const name = (await listed()).find((t) => t.n === take)?.name ?? `Take ${take}`, kept = await takes.add(shot, frame, jpg, { name: `Edits to ${name.replace(/^Edits to /, "")}` }), list = await listed();
      send("takes", list);
      return { saved: false, ...there, kept: kept.name, takes: list };
    }
    const next = to === undefined || to === "new" ? shot : await goodShot((await takes.read(to)).shot), after = formatShot(next), version = versionOf(after);
    if (next !== shot && !(await Promise.all(platesOf(film, next).map((dir) => isFilmed(film, dir)))).every(Boolean)) throw fault(409, `the footage of take ${to} is missing`);   // the page would have nothing to show, and no way back
    const own = to === "new" && text !== null;   // the one it comes from has what was saved, and the picture of that
    await takes.keep(take, own ? broughtOver(JSON.parse(text)) : shot, frame, own ? await savedPicture() ?? jpg : jpg);
    const n = to === "new" ? (await takes.add(shot, frame, jpg)).n : to ?? take, turns = n !== take && text !== null && after !== text;
    await takes.turnTo(n, ...(turns ? [take, text] : []));   // first, so that whoever hears of the new shot.json finds its take open
    known = after;           // before the write, so the watcher does not report it
    const untouched = () => { try { return readFileSync(join(film, "shot.json"), "utf8") === text; } catch { return true; } };   // someone else can have written it since
    try {
      if (after !== text && !await writeShot(film, after, untouched)) {
        known = before; await takes.turnTo(take);
        if (to === "new") await takes.remove(n);
        return saveShot(asked);
      }
    } catch (e) { known = before; await takes.turnTo(take); throw e; }
    if (turns) await takes.turnTo(n).catch(() => {});   // it already says the same
    const list = await listed();
    send("takes", list); send("shot", { version, take: n, shot: next, by });
    return { saved: true, version, take: n, takes: list };
  }

  async function goodShot(asked) {
    const shot = broughtOver(asked), problem = await problemIn(film, shot);
    if (problem) throw fault(422, problem);
    return shot;
  }

  async function route(req, res, next) {
    const { pathname, searchParams: ask } = new URL(req.url, "http://x");
    if (!pathname.startsWith("/api/") && !pathname.startsWith("/film/")) return next();

    if (pathname.startsWith("/film/")) {
      const file = await fileIn(film, join(film, decodeURIComponent(pathname.slice(5))));
      if (!file) return res.writeHead(404).end();
      const tag = `"${file.mtimeMs}-${file.size}"`, headers = { "content-type": TYPES[extname(file.path)] ?? "application/octet-stream", "cache-control": "no-cache", etag: tag };
      if (req.headers["if-none-match"] === tag) return res.writeHead(304, headers).end();
      return pour(file.path, res.writeHead(200, { ...headers, "content-length": file.size }));
    }
    if (pathname === "/api/film" && req.method === "GET") return json(res, 200, await inTurn(opening));   // after what the page before this one sent as it went
    if (pathname === "/api/events" && req.method === "GET") {   // the first event brings a page that was away up to date
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" }).write("retry: 1000\n\n");
      return inTurn(async () => {
        const text = await shotText(), list = await listed(), there = text !== null && await contents(text), said = await notes(film).catch(() => []);
        if (res.destroyed) return;
        tell(res, "hello", { folder: film, render: render.now(), filming: filming.now(), again: again.now(), coming: coming(), takes: list, ...there });   // nothing can happen between this
        tell(res, "notes", said); tell(res, "listening", isListening(film));
        listeners.add(res);                                              // and this
        opened();
        req.on("close", () => { listeners.delete(res); filming.gone(ask.get("by")); page.gone(); opened(); });
      });
    }
    // A page from another film, left open on this port, must not write into this one.
    if (req.headers["x-film"] && decodeURIComponent(req.headers["x-film"]) !== film) return json(res, 409, { error: "the studio has another video open now" });
    if (pathname === "/api/shot" && req.method === "PUT") { const b = await body(req); return json(res, 200, await inTurn(() => saveShot(b))); }
    if (pathname === "/api/filming" && req.method === "POST") { const { pages, by } = await body(req); await filming.show(pages, by); return json(res, 200, { ok: true }); }
    if (pathname === "/api/again" && req.method === "POST") return telling(req, res, during(again.start), "The page couldn’t be recorded again");
    if (pathname === "/api/again/with" && req.method === "POST") return telling(req, res, during(again.vary), "The page couldn’t be recorded again");
    if (pathname === "/api/again/choose" && req.method === "POST") { await again.choose((await body(req)).use); return json(res, 200, { ok: true }); }
    if (pathname === "/api/film" && req.method === "PATCH") { await title((await body(req)).name); return json(res, 200, { ok: true }); }
    if (pathname === "/api/still" && req.method === "PUT") {
      const jpg = picture((await body(req)).jpg);
      await mkdir(join(film, "public"), { recursive: true });
      await put(still, jpg);
      return json(res, 200, { ok: true });
    }
    const take = /^\/api\/takes\/(\d+)(\/restore)?$/.exec(pathname);
    if (take) {
      const n = Number(take[1]), b = req.method === "PATCH" ? await body(req) : null;
      return json(res, 200, await inTurn(async () => {
        if (req.method === "POST" && take[2]) await takes.restore(n);
        else if (req.method === "PATCH") await takes.change(n, b);
        else if (req.method === "DELETE") { if (n === await openNow()) throw fault(409, "it is the open take"); await takes.remove(n); }
        else throw fault(405, "not allowed");
        const all = await listed();
        send("takes", all);
        return { takes: all };
      }));
    }
    const note = /^\/api\/notes(?:\/(\d+|remove|restore|clear))?$/.exec(pathname);
    if (note && req.method === "POST") {
      const b = await body(req), does = { remove: removeNotes, restore: restoreNotes, clear: clearNotes }[note[1]];
      return json(res, 200, await (does ? does(film, b.ids, b.on) : note[1] ? sayMore(film, Number(note[1]), b.text, b.answer) : addNote(film, b)) ?? { ok: true });
    }
    if (pathname === "/api/agent/answer" && req.method === "POST") { page.answer(await body(req)); return json(res, 200, { ok: true }); }
    if (pathname === "/api/music" && req.method === "POST") return json(res, 200, { file: await music.add(req, ask.get("name") ?? "") });
    if (pathname === "/api/music/about" && req.method === "GET") return json(res, 200, await music.about(ask.get("file")));
    if (pathname === "/api/music/written" && req.method === "GET") return json(res, 200, await music.written(ask.get("file")));
    if (pathname === "/api/music/sound" && req.method === "GET") {
      const sound = await music.sound(ask.get("file"), Number(ask.get("start")), Number(ask.get("samples")));
      return res.writeHead(200, { "content-type": "application/octet-stream", "cache-control": "no-store", "content-length": sound.length }).end(sound);
    }
    if (pathname === "/api/background" && req.method === "GET") return json(res, 200, await backgrounds.list());
    if (pathname === "/api/background" && req.method === "POST") return json(res, 200, { file: await (ask.has("ours") ? backgrounds.addOurs(ask.get("ours")) : backgrounds.add(req, ask.get("name") ?? "")) });
    if (pathname === "/api/renders" && req.method === "GET") return json(res, 200, { files: await render.recent() });
    if (pathname === "/api/renders/picture" && req.method === "GET") { const jpg = await render.picture(ask.get("file")); return res.writeHead(200, { "content-type": "image/jpeg", "cache-control": "max-age=86400" }).end(jpg); }
    if (pathname === "/api/render" && req.method === "POST") {
      const { shot, kind, frame, score, tag } = await body(req);
      await renderTake(render, film, takes, { kind, frame, score, tag, shot: await goodShot(shot) });
      return json(res, 200, { ok: true });
    }
    if (pathname === "/api/render" && req.method === "DELETE") { await render.cancel(); return json(res, 200, { ok: true }); }
    if (pathname === "/api/reveal" && req.method === "POST") { await render.reveal((await body(req)).file); return json(res, 200, { ok: true }); }
    if (pathname === "/api/play" && req.method === "POST") { await render.play((await body(req)).file); return json(res, 200, { ok: true }); }
    json(res, 404, { error: "no such route" });
  }

  if (existsSync(film)) {
    let timer;   // editors write in several steps
    watch(film, (_, name) => { if (name === "shot.json") { clearTimeout(timer); timer = setTimeout(() => inTurn(() => changed()), 60); } });
  }
  const answer = (req, res, next) => route(req, res, next).catch((e) => { if (!res.headersSent) json(res, e.status ?? 500, { error: plainly(e) }); });
  return Object.assign(answer, { opening, desk: { film, page, takes: { list: listed, open: openNow }, keep, title, music, render, filming, vary: during(again.vary), oneByOne, expect }, shown: () => listeners.size > 0, saved: () => last, busy: () => !!(making || render.now() || filming.now()) });   // what would be lost if the studio stopped now
}
