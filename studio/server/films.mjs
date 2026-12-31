// All the films. Every address names the one it is about: a film's page is /videos/<name>/, and its calls and files lie
// under it. So two tabs with two films can't write into each other's.
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, realpathSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { scenesOf } from "../../engine/scenes.js";
import { body, filmApi, json, telling } from "./api.mjs";
import { begin } from "./begin.mjs";
import * as camera from "./camera.mjs";
import { belongTo, fault, GONE, plainly, projectOf, readFilm, titleOf } from "./film.mjs";
import { choose, readyWindow } from "./folders.mjs";
import { mcpOf } from "./mcp.mjs";
import { sweepProfile } from "./profile.mjs";
import { sweep } from "./run.mjs";
import { proof, runs } from "./running.mjs";
import { change, forPage, newer, rendersFolder, settings } from "./settings.mjs";
import { KNOWS } from "./tools/all.mjs";
import { press, toFront } from "./window.mjs";
import { FILMS } from "./where.mjs";

const START = "/videos/", WAITS = 4000;   // ms since a page that waits for a film last asked for it: it is still there

export function studio(port, given) {   // given: the film it was started on, if there was one. It may lie outside films/
  mkdirSync(FILMS, { recursive: true });
  const real = (path) => { try { return realpathSync.native(path); } catch { return path; } };   // where it lies when links are followed. One film with two names would have two of everything that saves it
  const started = given && real(given), own = started && ([FILMS, real(FILMS)].includes(dirname(started)) ? basename(started) : readdirSync(FILMS).find((name) => real(join(FILMS, name)) === started) ?? `~${basename(started)}`);
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`], apis = new Map();
  let making = 0;   // films on their way in
  let coming = null;   // what is being done for a film now, as { say }
  // The pages that wait for a film, one for each agent: the same for its own, the address of the one made since the agent last
  // had its page to show, and when that page last asked. Its name comes from the agent's, so it still holds in the next studio.
  const pages = new Map(), pageOf = ({ id }) => { const name = createHash("sha256").update(id).digest("hex").slice(0, 12); if (!pages.has(name)) pages.set(name, { name, coming: null, made: null, looked: 0 }); return pages.get(name); };
  // An agent's tools need the key, which is new at every start and lies where only the person can read it (running.mjs).
  const key = randomBytes(24).toString("base64url"), nameOf = (film) => (film === started ? own : basename(film)), addressOf = (film) => `${START}${encodeURIComponent(nameOf(film))}/`;
  const up = () => runs(port, { key, knows: KNOWS, films: [...apis].filter(([, api]) => api.shown()).map(([film]) => nameOf(film)) });
  const folderOf = (name) => (name === own ? started : !name.startsWith(".") && readdirSync(FILMS).includes(name) ? join(FILMS, name) : null);
  sweep(FILMS, ".new"); sweepProfile();
  for (const [end, code] of [["SIGHUP", 129], ["SIGINT", 130], ["SIGTERM", 143]]) process.on(end, () => { Promise.race([Promise.all([...apis.values()].map((api) => api.saved())), new Promise((ok) => setTimeout(ok, 1000))]).then(() => process.exit(code)); });   // once a save that is under way is done. A browser that is looking at a page would hold them off

  async function about(film, req, res, next) {
    if (req.url === "/") return next();   // the page, which then asks for its film
    if (!film || !existsSync(film)) return !/^\/(api|film)\//.test(req.url) ? next() : req.url === "/api/film" ? json(res, 200, await opening(film)) : json(res, 404, { error: "the video’s folder was moved, renamed or deleted. Put it back, then try again" });
    return apiOf(film)(req, res, next);
  }
  const apiOf = (film) => { if (!apis.has(film)) apis.set(film, filmApi(film, port, up)); return apis.get(film); };
  const opening = async (film) => (film && existsSync(film) ? apiOf(film).opening() : film ? readFilm(film) : { missing: { kind: "gone", title: GONE, detail: "It may have been renamed or deleted.", commands: [] } });
  // A film's page has the film in it from the start. Its first picture then has the film's shape and its rows, so nothing moves when the rest comes.
  const inPage = async (html, address) => {
    const [, name] = /^\/videos\/([^/?]+)\/(?:\?|$)/.exec(address) ?? [];
    if (!name) return html;
    const film = await Promise.resolve().then(() => opening(folderOf(decodeURIComponent(name)))).catch(() => null);   // the page asks itself then
    return film ? html.replace("</head>", () => `<script>film = ${JSON.stringify(film).replaceAll("<", "\\u003c")}</script>\n</head>`) : html;
  };

  // Newest first, each with the picture it was last seen as, else its newest take's, else the page it films.
  async function list() {
    const names = (await readdir(FILMS).catch(() => [])).filter((n) => !n.startsWith(".")), at = async (...path) => (await stat(join(...path)).catch(() => null))?.mtimeMs ?? 0;
    const all = await Promise.all([...new Set([...names, ...(own ? [own] : [])])].map(async (name) => {
      const film = folderOf(name), changed = film && await at(film, "shot.json");
      if (!changed) return null;
      const taken = (await readdir(join(film, "takes")).catch(() => [])).map((f) => Number(/^(\d+)\.jpg$/.exec(f)?.[1] ?? -1)), take = Math.max(-1, ...taken);
      const plate = await readFile(join(film, "shot.json"), "utf8").then(JSON.parse).then((shot) => scenesOf(shot)[0].plate).catch(() => null);
      let still = null;
      for (const file of ["public/still.jpg", ...(take < 0 ? [] : [`takes/${take}.jpg`]), ...(plate?.dir ? [`${plate.dir}/proxy/f00000.png`] : [])]) if (!still) { const made = await at(film, file); if (made) still = `${START}${encodeURIComponent(name)}/film/${file}?${made}`; }
      return { folder: name, name: titleOf(film), project: await projectOf(film), address: `${START}${encodeURIComponent(name)}/`, changed: Math.max(changed, await at(film, "takes")), still };
    }));
    return all.filter(Boolean).sort((a, b) => b.changed - a.changed);
  }

  const during = (f) => (...ask) => { making++; return f(...ask).finally(() => { making--; }); }, make = during(async (asked, tell, signal, agent) => {
    const mine = coming = { say: "Opening the page" }, page = agent && pageOf(agent);
    if (page) page.coming = mine;
    try {
      const end = await begin(asked, (line) => { if (line.say) mine.say = line.say; tell(line); }, signal);
      if (end.film && page) page.made = addressOf(end.film);
      return end;
    } finally { if (coming === mine) coming = null; if (page?.coming === mine) page.coming = null; }
  });
  const forAgents = Object.fromEntries(Object.entries(camera).map(([name, f]) => [name, during(f)]));
  // from: the film the person came from. One made of an address has no folder of its own, so it goes with that one.
  const start = (req, res, from) => telling(req, res, async (...ask) => {
    const { film, ...end } = await make(...ask), beside = film && from && folderOf(from), project = beside && await projectOf(beside);
    if (project && !await projectOf(film)) await belongTo(film, project);
    return film ? { film: addressOf(film) } : end;
  }, "The video couldn’t be made");

  // What an agent's tools work on: one film, or the studio alone for those that need none.
  const mcp = mcpOf(key, (name) => {
    const film = name === undefined ? started : folderOf(name), all = { list, make, folderOf, nameOf, camera: forAgents, address: (film) => `http://127.0.0.1:${port}${addressOf(film)}`, shown: (film) => !!apis.get(film)?.shown(), waiting: (agent) => { const page = pageOf(agent); page.made = null; return `http://127.0.0.1:${port}${START}?making=${page.name}`; }, waited: (agent) => Date.now() - pageOf(agent).looked < WAITS };
    if (name !== undefined && !(film && existsSync(film))) throw fault(404, `there is no video called "${name}" any more. Call open_video to see which there are`);
    return { studio: all, ...(film && apiOf(film).desk) };
  });

  async function route(req, res, next) {
    // The studio writes files and starts programs, so only its own page may talk to it, whatever name another site points at 127.0.0.1.
    // A frame or a picture on another site sends no origin, but the browser says where it is from. A link that opens the studio is fine.
    const { host, origin, "sec-fetch-site": from, "sec-fetch-dest": into } = req.headers, elsewhere = (from === "cross-site" || from === "same-site") && into !== "document";
    if (!hosts.includes(host) || elsewhere || (origin && !hosts.some((h) => origin === `http://${h}`))) return json(res, 403, { error: "forbidden" });
    const { pathname, search, searchParams } = new URL(req.url, "http://x"), to = (address) => res.writeHead(302, { location: address }).end();
    if (pathname === "/") return to(own ? `${START}${encodeURIComponent(own)}/` : START);
    if (pathname === "/films") return to(START);
    if (pathname === START) { req.url = "/"; return next(); }
    if (pathname === "/api/films" && req.method === "GET") return json(res, 200, await list());
    if (pathname === "/api/coming" && req.method === "GET") {
      const its = searchParams.get("for"), page = pages.get(its);   // without a name: a page for whatever comes first
      if (page) page.looked = Date.now();
      return json(res, 200, { say: (its === null ? coming : page?.coming)?.say ?? null, made: page?.made ?? null });
    }
    if (pathname === "/api/settings" && req.method === "GET") { if (searchParams.has("open")) readyWindow(); return json(res, 200, forPage()); }
    if (pathname === "/api/settings" && req.method === "PUT") { const { quality, renders, tag } = await body(req); change({ ...(quality !== undefined && { quality }), ...(tag !== undefined && { tag }), ...(renders === null && { renders }) }); return json(res, 200, forPage()); }
    if (pathname === "/api/settings/newer" && req.method === "GET") return json(res, 200, { newer: await newer() });
    if (pathname === "/api/settings/folder" && req.method === "POST") {   // the only way to one: the person points at it
      const gone = new AbortController(); res.on("close", () => gone.abort());
      const before = settings().renders, path = await choose("Choose the folder for your renders", false, gone.signal, true);
      if (path) { change({ renders: path }); await rendersFolder().catch((e) => { change({ renders: before }); throw e; }); }
      return json(res, 200, forPage());
    }
    if (pathname === "/api/who") return res.writeHead(200).end(proof(key, search.slice(1, 100)));
    if (pathname === "/api/here") return mcp.here(req, res);
    if (pathname === "/mcp") return mcp.answer(req, res, body);
    if (pathname === "/api/start" && req.method === "POST") return !mcp.allowed(req) ? mcp.wrongKey(res) : start(req, res, searchParams.get("of"));
    if (pathname === "/api/window/film" && req.method === "POST") { press(); return json(res, 200, { ok: true }); }   // the button in the browser window, pressed from here
    if (pathname === "/api/window/front" && req.method === "POST") { await toFront(); return json(res, 200, { ok: true }); }

    const [, name, rest] = /^\/videos\/([^/]+)(\/.*)?$/.exec(pathname) ?? [];
    if (!name) return started ? about(started, req, res, next) : pathname.startsWith("/api/") ? json(res, 404, { error: "no video is named" }) : next();   // a call that names no film means the one the studio was started on
    if (!rest) return to(`${pathname}/${search}`);
    if (rest === "/mcp") return mcp.answer(req, res, body, decodeURIComponent(name));
    req.url = rest + search;
    return about(folderOf(decodeURIComponent(name)), req, res, next);
  }
  const answer = (req, res, next) => route(req, res, next).catch((e) => { if (!res.headersSent) json(res, e instanceof URIError ? 400 : e.status ?? 500, { error: plainly(e) }); });
  return Object.assign(answer, { up, inPage, busy: () => making > 0 || [...apis.values()].some((film) => film.busy()) });
}
