// Making a film from a web page: a look at the page, its picture, and a first move to play with.
import { existsSync, mkdirSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { GONE, isHere, openPage, picture as pictureOf, sentAway } from "../../engine/capture/open.mjs";
import { formatShot, marksOf, pageOf, PLATES } from "./film.mjs";
import { missing } from "./needs.mjs";
import { withCopy, writeRecipe } from "./profile.mjs";
import { clean } from "./recipe.mjs";
import { run, unfinished } from "./run.mjs";
import { FILMS, ROOT } from "./where.mjs";

export const PAGE = { width: 1440, height: 900 };
const MOVING = 5, STUCK = 90000;   // seconds; ms after which a page that has shown nothing new is given up

// What went wrong, in words for the person: what it is, what to do about it and, from a program, its last lines. agent: what
// an agent does about it, where that is something else.
export const trouble = (title, detail, lines, agent) => Object.assign(new Error(`${title}. ${detail}`), { trouble: { title, detail, lines }, ...(agent && { agent: `${title}. ${agent}` }) });
// Before anything is filmed or rendered. Otherwise the person hears of a program that couldn't be started, and not which one to get.
export async function needed() {
  const [lack] = await missing();
  if (lack) throw trouble(`${lack.what} is missing`, `${lack.why} ${lack.how.startsWith("http") ? "Get it from" : "Install it with"} ${lack.how}`);
}

// ---------- addresses ----------
const LOCAL = /^(localhost|[\w-]+\.(localhost|local|test)|\d+(\.\d+){3}|\[[\da-f:]+\])(:|\/|$)/i;
// What someone named, as { url } or, for something on this computer, as { path }.
export function readAddress(text) {
  const said = text.trim().replace(/^(["'])(.*)\1$/, "$2");
  if (/^file:/i.test(said)) { try { return { path: fileURLToPath(said) }; } catch { /* not a file's address */ } }
  if (/^(\/|~(\/|$))/.test(said)) {
    const path = resolve(said.replace(/^~/, homedir()));
    return { path: existsSync(path) ? path : path.replace(/\\(.)/g, "$1") };   // a terminal writes a space as "\ "
  }
  const url = /^[a-z]+:\/\//i.test(said) ? said : `${LOCAL.test(said) ? "http" : "https"}://${said}`;
  if (!said || /^\./.test(said) || !/^https?:/i.test(url) || !URL.canParse(url) || !(LOCAL.test(new URL(url).host) || new URL(url).hostname.includes("."))) throw trouble(said ? `“${said.slice(0, 60)}” isn’t an address` : "There is no address yet", "Type one like example.com or localhost:3000, or the full path of a folder or an HTML file, starting with / or ~.");
  return { url: Object.assign(new URL(url), { username: "", password: "" }).href };
}
export const fileAddress = (path) => pathToFileURL(resolve(path)).href;

export const slug = (words) => words.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^(.{0,40})(-.*)?$/, "$1").replace(/^-|-$/g, "").slice(0, 40);
const siteOf = (url) => { const { hostname, pathname } = new URL(url); return LOCAL.test(hostname) ? "" : hostname.replace(/^www\./, "").split(".")[0] || pathname.split("/").pop().replace(/\.\w+$/, ""); };
const lastOf = (url) => { const { host, pathname } = new URL(url); return pathname.split("/").findLast(Boolean)?.replace(/\.\w+$/, "") || host; };   // a page on this computer whose title has no letters for a folder's name
// The site's name for itself. Many titles hold the page's name too, so the part that is also in the address goes first.
export function nameOf({ url, site, title }) {
  const host = slug(siteOf(url)).replaceAll("-", ""), parts = title.slice(0, 200).split(/\s+[|–—·•:-]\s+|:\s+/).filter((p) => slug(p));
  return slug(site) || slug(parts.find((p) => host && slug(p).replaceAll("-", "").includes(host)) ?? parts[0] ?? "") || slug(siteOf(url)) || slug(lastOf(url)) || "film";
}

// ---------- a look at the page ----------
export const placeOf = (url) => (new URL(url).protocol === "file:" ? decodeURIComponent(basename(new URL(url).pathname)) : new URL(url).host);
// Opens it as a visitor would. `seen` gets a picture as soon as there is one, `say` what is going on.
export async function look(url, { where = placeOf(url), scroll = 0, signal, say = () => {}, seen = () => {} } = {}) {
  signal?.throwIfAborted();
  say(`Opening ${where}`);
  const browser = await chromium.launch({ channel: "chrome", chromiumSandbox: true }).catch((e) => { throw /not found/.test(e.message) ? trouble("Google Chrome isn’t on this computer", "The studio records pages with it. Install it, then try again.") : e; });
  const close = () => browser.close().catch(() => {});
  signal?.addEventListener("abort", close);
  let stuck = false;
  const late = setTimeout(() => { stuck = true; close(); }, STUCK);
  try {
    signal?.throwIfAborted();
    const page = await browser.newPage({ viewport: PAGE, ignoreHTTPSErrors: isHere(url) });
    let answer;
    page.on("response", (r) => { if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) answer = r; });
    await openPage(page, url, 15000, 15000).catch((e) => { if (!e.message.includes("ERR_HTTP_RESPONSE_CODE_FAILURE")) throw e; });   // an error without a page: its number says enough
    if (answer?.status() >= 400) throw refused(answer.status(), where);
    seen(await pictureOf(page, { type: "jpeg", quality: 80 }));
    await page.waitForTimeout(1500);
    if (await sentAway(page, url)) throw signIn(where);
    if (scroll) await page.evaluate((by) => scrollBy({ top: by, behavior: "instant" }), scroll);
    say("Checking for animations");
    await page.waitForTimeout(2500);
    const picture = () => pictureOf(page, { caret: "hide" }), first = await picture();
    let moves = false;
    for (let i = 0; i < 3 && !moves; i++) { await page.waitForTimeout(400); moves = !first.equals(await picture()); }
    seen(await pictureOf(page, { type: "jpeg", quality: 80 }));
    const names = await page.evaluate(() => ({ title: document.title, site: document.querySelector('meta[property="og:site_name"]')?.content ?? "" }));
    return { url, moves, marks: await page.evaluate(namedElements), name: nameOf({ url, ...names }) };
  } catch (e) {
    signal?.throwIfAborted();
    throw e.trouble ? e : stuck ? stopped() : didNotOpen(e, where);
  } finally {
    clearTimeout(late);
    signal?.removeEventListener("abort", close);
    await close();
  }
}
export const signIn = (where) => trouble("This page needs a sign-in", `${where} only shows it to people who are signed in. Use a page that’s open to everyone, or run the site on this computer without the sign-in.`, undefined, "Call sign_in with this address, so that the person can sign in. Then try again");
export const refused = (status, where) => ([401, 403, 407].includes(status) ? signIn(where) : status === 404 ? trouble("There is no page at that address", `${where} is running, but has nothing there. Check the rest of the address.`) : trouble(`The page answers with an error (${status})`, "Open it in your browser to see what is wrong with it."));
const stopped = () => trouble("The page stopped answering", "Something on it runs without an end. Open it in your browser to see what is wrong with it.");
export function didNotOpen(e, where) {
  const why = e.message.split("\n")[0], is = (...codes) => codes.some((c) => why.includes(c)), local = LOCAL.test(where);
  if (is("ERR_NAME_NOT_RESOLVED")) return trouble(`There is no site called ${where}`, "Check the address for a typing mistake.");
  if (is("ERR_INTERNET_DISCONNECTED")) return trouble("This computer is offline", "Connect to the internet, then try again. Pages on this computer still work.");
  if (is("ERR_CONNECTION_REFUSED", "ERR_EMPTY_RESPONSE", "ERR_CONNECTION_RESET")) return trouble(`Nothing answers at ${where}`, local ? "Start the site first, or name its folder and the studio starts it for you." : "The site may be down. Open it in your browser to check.", undefined, local ? "Start the site first, with its dev script in a terminal of your own, and give the address it prints" : undefined);
  if (is("ERR_UNSAFE_PORT")) return trouble("Browsers refuse to open that port", "Run the site on another one, like 3000.");
  if (is("Timeout", "ERR_TIMED_OUT", "ERR_CONNECTION_TIMED_OUT")) return trouble(`${where} doesn’t answer`, "It had 30 seconds to load. Check that it opens in your browser, then try again.");
  if (is("ERR_INVALID_AUTH_CREDENTIALS")) return signIn(where);   // it asks in a window of the browser's own
  if (is("ERR_TOO_MANY_REDIRECTS")) return trouble("That address keeps redirecting", "It never reaches a page. Open it in your browser to check. It may need a sign-in.");
  if (is("ERR_FILE_NOT_FOUND")) return trouble(`There is no file called ${where} there`, "It may have been moved, renamed or deleted. Check its path.");
  if (is("ERR_CERT")) return trouble(`Browsers don’t trust the certificate of ${where}`, "It may have expired or belong to another address. Open the site in your browser to see what is wrong with it.");
  if (is("ERR_SSL")) return trouble(`${where} has no secure connection`, "Try the address with http:// in front.");
  if (is("Download is starting", "ERR_ABORTED")) return trouble("That address is a file, not a page", "Use the address of a web page.");
  if (GONE.test(why)) return trouble("The page went on to another address", "Use the address it ends at.");
  return trouble("The page didn’t open", `Open it in your browser to see what is wrong with it. The error was ${/ERR_\w+/.exec(why)?.[0] ?? why.replace(/^page\.\w+: /, "")}.`);
}

// What the camera can aim at by name: the headings, links, buttons, fields and pictures in view, each with a selector that finds it again.
// pressed: also whatever else a hand can press, whether the page says so or only shows it by the pointer.
export function namedElements({ pressed = false, most = 40 } = {}) {
  const nth = (e) => { let n = 1; while ((e = e.previousElementSibling)) n++; return n; };   // not by parent.children: in a form that may be a field called so
  const path = (e) => { const parts = []; for (; e && e !== document.body; e = e.parentElement) parts.unshift(`${CSS.escape(e.localName)}:nth-child(${nth(e)})`); return ["body", ...parts].join(" > "); };
  const used = new Set(), found = [], KINDS = "h1, h2, h3, h4, [role=heading], a, button, [role=button], input, textarea, select, img, video", PRESSED = `${KINDS}, summary, [contenteditable]:not([contenteditable=false]), ${["link", "menuitem", "menuitemcheckbox", "menuitemradio", "tab", "option", "checkbox", "radio", "switch", "treeitem"].map((r) => `[role=${r}]`)}`;
  const hand = (e) => e && getComputedStyle(e).cursor === "pointer", is = (e) => Element.prototype.matches.call(e, PRESSED) || (hand(e) && !hand(e.parentElement));
  for (const e of pressed ? [...document.querySelectorAll("*")].filter(is) : document.querySelectorAll(KINDS)) {
    const b = e.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2, top = document.elementFromPoint(x, y);
    if (b.width < 12 || b.height < 8 || b.width * b.height > innerWidth * innerHeight * 0.7 || !top || !(e.contains(top) || top.contains(e))) continue;
    const text = (e.innerText?.trim() || e.getAttribute("aria-label") || e.alt || e.placeholder || "").replace(/\s+/g, " ") || { IMG: "Picture", VIDEO: "Video" }[e.tagName] || e.localName;
    const words = text.length <= 24 ? text : text.slice(0, 25).replace(/\s?\S*$/, "") || text.slice(0, 24);
    let name = words; for (let n = 2; used.has(name); n++) name = `${words} ${n}`;
    used.add(name); found.push({ name, target: path(e), size: /^H\d$/.test(e.tagName) ? parseFloat(getComputedStyle(e).fontSize) : 0 });
    if (found.length === most) break;
  }
  return found;
}

// ---------- the film ----------
// Films a recipe into a plate folder, which need not be the one it names, and lists its frames. rehearse: only runs through
// it, with a script that knows the parts of a page (capture.mjs).
// It gives what the recorder has to say. The folder only keeps what the studio needs of that, without the page's title and with
// nothing in its address that lets someone in.
export async function capture({ storage, replace, isolate, ...recipe }, plate, { seconds = recipe.duration, rehearse, ...how } = {}) {   // the studio never writes these, and a video can come from someone else
  if (recipe.window && recipe.window !== true) throw trouble("This page can’t be recorded again", "It was recorded with a sign-in that isn’t on this computer. Ask your agent to record it as a new scene.");
  const temp = await mkdtemp(join(tmpdir(), "second-unit-")), file = join(temp, "recipe.json");
  try {
    await writeFile(file, JSON.stringify({ ...recipe, out: plate, duration: seconds }));
    if (rehearse) await writeFile(join(temp, "rehearse.js"), rehearse);
    const film = (profile) => run(["engine/capture/capture.mjs", file, ...(profile ? ["--profile", profile] : []), ...(rehearse ? ["--rehearse", join(temp, "rehearse.js")] : [])], how);
    await (recipe.window ? withCopy(how.signal, film) : film());
    const report = join(plate, "report.json"), told = JSON.parse(await readFile(report, "utf8")), { frames, fps, clip, signIn } = told;
    await writeFile(report, JSON.stringify({ url: clean(told.url), frames, fps, clip, signIn }));
    await run(["engine/tools/manifest.mjs", plate], how);
    return told;
  } catch (e) { throw e.message === "stuck" ? stopped() : /^(net::|Download is starting)/.test(e.message) || GONE.test(e.message) || (rehearse && /^Timeout (15|30)000ms/.test(e.message)) ? didNotOpen(e, placeOf(recipe.url)) : /^Timeout/.test(e.message) ? trouble("Taking the picture took too long", "Your computer may be busy. Try again in a moment.") : e; }
  finally { await rm(temp, { recursive: true, force: true }); }
}

export const BARE = "html{scrollbar-width:none} ::-webkit-scrollbar{display:none}";
export const settled = (steps, card) => card && !steps.length ? [] : [{ do: "wait", ms: 1500 }, ...steps, { do: "wait", ms: 2500 }];
// Calm, for whoever directs it after that: the whole page a little from the side, and slowly nearer.
const calmly = (length, middle) => [{ t: 0, at: middle, width: 1720, yaw: -6, pitch: 3, focus: middle, fstop: 8, ease: "smootherstep" }, { t: length, at: middle, width: 1560, yaw: -3, pitch: 2, focus: middle, fstop: 8 }];

// One page of a film: its recipe, its plate and a first move over it, given as a shot. `still`: one picture for now, also of a
// page that moves. The recipe then asks for more than the plate holds, and the studio films the rest when it opens the film.
// A page out of the browser window brings its plate along, and the steps that lead to it. So does one that an agent wants
// (rehearse.mjs), which also says how long its scene is, what happens on it meanwhile, and what is only there at the end.
async function filmPage(film, called, { url, moves, marks, plate: taken, scale: sharp, setup, now, window, signIn, length, during = [], later = [], css = "", patient, card, scene }, { fps = 60, scroll = 0, seconds, still = false, folder, signal, say = () => {} }) {
  const one = 1 / fps, whole = seconds ?? (moves ? length ?? MOVING : one), scale = sharp ?? (whole < 0.1 ? 6 : 4), dir = `${PLATES}/${called}`, plate = join(film, dir);
  const recipe = {
    url, out: `../${dir}`, viewport: PAGE, scale, fps, duration: whole, now: now ?? new Date().toISOString().slice(0, 19),
    css: BARE + (css && ` ${css}`), ...(patient && { patient }), ...(card && { card }), ...(scene && { scene }),
    setup: settled(setup ?? (scroll ? [{ do: "scroll", by: scroll }] : []), card),
    steps: [...marks.map(({ name, target }) => ({ at: 0, do: "mark", name, target })), ...during, ...later.map(({ name, target }) => ({ at: Number((whole - 2 * one).toFixed(4)), do: "mark", name, target }))],
    ...(folder && { folder }),   // where the site is, for when its address has changed
    ...(window && { window }), ...(signIn && { signIn }),   // filmed again with the sign-ins of the browser window
  };
  await mkdir(join(film, "capture"), { recursive: true });
  await writeRecipe(join(film, `capture/${called}.capture.json`), recipe);
  if (taken) { await mkdir(dirname(plate), { recursive: true }); await rename(taken, plate); }
  else {
    say(still || whole < 0.1 ? "Taking its picture" : `Recording ${whole} s of the page, picture by picture. This can take a few minutes`);
    await capture(recipe, plate, { seconds: still ? one : whole, signal });
  }

  // A first move to play with: the whole page, then in on its largest heading, or on the first thing with a name.
  const shot = JSON.parse(await readFile(join(ROOT, "studio/new.shot.json"), "utf8"));
  shot.plate = { dir, page: [PAGE.width, PAGE.height], scale, ...shot.plate };
  if (length) return { ...shot, duration: length, keys: calmly(length, [PAGE.width / 2, PAGE.height / 2]) };
  const there = await marksOf(film, shot), [first] = marks.filter((m) => there[m.name]).sort((a, b) => b.size - a.size), middle = [PAGE.width / 2, PAGE.height / 2];
  const at = first?.name ?? middle, width = first ? Math.min(1100, Math.max(420, there[first.name].w * 1.6)) : 800;
  shot.keys = [{ t: 0, at: middle, width: 1900, yaw: 0, pitch: 0, focus: middle, fstop: 5.6, ease: "smootherstep" }, { t: 3, at, width: Math.round(width), yaw: -18, pitch: 6, focus: at, fstop: 2.8 }];
  return shot;
}

// Built under a hidden name, so there is either a whole film in films/ or none.
let count = 0;
export async function makeFilm(page, { name, picture, ...how }) {
  const film = join(FILMS, `${unfinished(".new")}-${++count}`), { signal } = how;
  try {
    if (page.plate) how.say?.("Making the video");
    const shot = await filmPage(film, "page", page, how);
    if (picture) await writeFile(join(film, "public/still.jpg"), picture);   // for the list of videos, until the film has been seen
    await writeFile(join(film, "shot.json"), formatShot(shot));
    await run(["engine/tools/proxies.mjs", film], { signal });
    for (let i = 1; ; i++) {   // the first free name
      const called = join(FILMS, `${name}${i > 1 ? `-${i}` : ""}`);
      if (!existsSync(called)) try { await rename(film, called); return called; } catch (e) { if (!["ENOTEMPTY", "EEXIST"].includes(e.code)) throw e; }
    }
  } catch (e) {
    await rm(film, { recursive: true, force: true });
    throw e;
  }
}

const claimed = (folder) => { try { mkdirSync(folder); return true; } catch (e) { if (e.code === "EEXIST") return false; throw e; } };
// Another page for a film that is there already, as a scene of its own and what is on the page. The scene is only in the
// shot once the person's page has put it there. It is made beside the film's others, under a name nothing else has.
export async function addPage(film, page, how) {
  const plates = join(film, PLATES), { fps } = JSON.parse(await readFile(join(film, "shot.json"), "utf8"));
  let n = 2; while (existsSync(join(film, `capture/page-${n}.capture.json`)) || !claimed(join(plates, `page-${n}`))) n++;
  const called = `page-${n}`, gone = () => Promise.all([rm(join(plates, called), { recursive: true, force: true }), rm(join(film, `capture/${called}.capture.json`), { force: true })]);
  try {
    if (page.plate) how.say?.("Adding the scene");
    const { plate, duration, keys } = await filmPage(film, called, page, { ...how, fps });
    await run(["engine/tools/proxies.mjs", film, join(plates, called)], how);
    how.signal?.throwIfAborted();
    return { scene: { plate, duration, keys }, page: await pageOf(film, plate) };
  } catch (e) { await gone(); throw e; }
}
