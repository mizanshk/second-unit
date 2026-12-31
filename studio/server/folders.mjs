// From a folder on this computer to an address the camera can open: finding it, its dev server, or serving its pages.
import { existsSync } from "node:fs";
import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, sep } from "node:path";
import { fault, short } from "./film.mjs";
import { trouble } from "./make.mjs";
import { tied } from "./run.mjs";
import { serveFolder } from "./serve.mjs";

const SCRIPTS = ["dev", "start", "serve", "develop"], LOCKS = { "pnpm-lock.yaml": "pnpm", "yarn.lock": "yarn", "bun.lock": "bun", "bun.lockb": "bun", "package-lock.json": "npm" };
const PATIENCE = 120000, WRITTEN = 12;   // ms for a dev server to come up; lines of its output worth showing
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function output(child, signal) {
  const parts = [];
  let said = "";
  child.stdout.on("data", (d) => parts.push(d)); child.stderr.on("data", (d) => { said += d; });
  signal?.addEventListener("abort", child.stop);
  const code = await new Promise((ok) => { child.on("error", () => ok(-1)); child.on("close", ok); });
  signal?.removeEventListener("abort", child.stop);
  signal?.throwIfAborted();
  return { code, said, text: Buffer.concat(parts).toString() };
}

// ---------- choosing one ----------
// The Mac's own window for it. One is kept ready while the settings are open, so that it opens at once.
let ready = null;
export function readyWindow() {
  if (ready) return;
  const one = ready = tied("osascript", ["-l", "JavaScript", join(import.meta.dirname, "folder-window.js")], { told: true }), gone = () => { if (ready === one) ready = null; };
  one.on("error", gone); one.on("exit", gone); one.stdio[4].on("error", () => {});
}
// Null when the person closes it without choosing.
export async function choose(prompt, page, signal, make = false) {   // make: a new folder can be made in it
  readyWindow();
  const child = ready, over = output(child, signal);
  ready = null;
  child.stdio[4].end(JSON.stringify({ prompt, page, make }));
  let path = null;
  try {
    const { code, text } = await over;
    if (code) throw trouble("The window to choose a folder didn’t open", "Try again.");
    return path = text.replace(/\n$/, "") || null;
  } finally { if (!path) readyWindow(); }   // nothing was chosen, so it may be asked for again
}

// ---------- its site ----------
// Gives { url } and, when that says nothing to anyone, { where }, or { ask } when a script of its own has to be run for that,
// and what has to be done before that, if its packages aren't there. `run` is the script the person said yes to.
export async function siteIn(folder, run, { say, signal }) {
  const text = await readFile(join(folder, "package.json"), "utf8").catch(() => null);
  let pack = null;
  try { pack = text && JSON.parse(text); } catch { throw trouble("This folder’s package.json can’t be read", "It isn’t valid JSON. Fix it, then try again."); }
  const script = SCRIPTS.find((s) => typeof pack?.scripts?.[s] === "string");
  if (!script) {
    const pages = (await readdir(folder)).filter((f) => /\.html?$/i.test(f)), page = pages.find((f) => /^index\.html?$/i.test(f)) ?? (pages.length === 1 ? pages[0] : null);
    if (page) return { url: `${await serve(folder)}${/^index\.html?$/i.test(page) ? "" : encodeURIComponent(page)}`, where: page };
    if (pages.length) throw trouble("This folder has several pages and no index.html", "Name the page itself, with its path.");
    throw pack ? trouble("This project has no dev script", "Its package.json has no script called dev or start. Start the site yourself, then use its address.") : trouble("There is no site in this folder", "It has no package.json and no HTML page. Name the folder a site is in.");
  }
  say("Looking for its dev server");
  const there = started.get(folder) ?? await serverOf(folder, pack.scripts[script], signal), manager = managerOf(folder, pack), command = `${manager} run ${script}`;
  if (there) return { url: there };
  if (run !== script) return { ask: { command, script, ...(lacks(folder, pack) && { first: `${manager} install` }) } };
  say(`Starting ${command}`);
  return launch(folder, pack, manager, script, signal);
}

const served = new Map(), started = new Map();   // folder -> its address, for as long as the studio runs or the dev server it started there
async function serve(folder) {
  if (!served.has(folder)) served.set(folder, await serveFolder(folder));
  return served.get(folder);
}

function managerOf(folder, pack) {
  for (let at = folder; ; at = dirname(at)) {
    const lock = Object.keys(LOCKS).find((l) => existsSync(join(at, l)));
    if (lock) return LOCKS[lock];
    if (existsSync(join(at, ".git")) || at === homedir() || at === dirname(at)) break;
  }
  return /^(npm|pnpm|yarn|bun)@/.exec(pack.packageManager)?.[1] ?? "npm";
}

// Whether a browser would get a page there. A first answer can take long, while the page is being built.
async function answers(url) {
  try {
    const res = await fetch(url, { headers: { accept: "text/html" }, redirect: "manual", signal: AbortSignal.timeout(15000) });
    res.body?.cancel().catch(() => {});
    return (res.status >= 300 && res.status < 400) || /html/.test(res.headers.get("content-type") ?? "");
  } catch (e) { return /CERT|VERIFY/.test(e.cause?.code ?? ""); }   // it speaks https with a certificate of its own
}

// What lsof names, each with the program it belongs to.
function named(text) {
  let pid = 0;
  return text.split("\n").flatMap((l) => { if (l[0] === "p") pid = Number(l.slice(1)); return l[0] === "n" ? [[pid, l.slice(1)]] : []; });
}
// The dev server that already runs: a program that listens and works in that folder. The port its script or settings
// name comes first, and then it is enough if it was started from a folder above.
async function serverOf(folder, script, signal) {
  const home = await realpath(folder), { text } = await output(tied("lsof", ["-nP", "-iTCP", "-sTCP:LISTEN", "-Fpn"]), signal);
  const listening = named(text).filter(([pid]) => pid !== process.pid).map(([pid, at]) => ({ pid, port: Number(at.split(":").at(-1)) }));
  if (!listening.length) return null;
  const { text: found } = await output(tied("lsof", ["-a", "-d", "cwd", "-p", [...new Set(listening.map((l) => l.pid))].join(), "-Fpn"]), signal), folders = new Map(named(found));

  let said = script;
  for (const f of await readdir(folder)) if (/^(\.env(\.\w+)*|angular\.json|[\w.-]+\.config\.\w+)$/.test(f)) said += `\n${await readFile(join(folder, f), "utf8").catch(() => "")}`;
  const ports = [...said.matchAll(/(?:--port|\bport\b["']?|(?:^|\s)-p)\s*[:=]?\s*(\d{2,5})\b/gi)].map((m) => Number(m[1]));
  const within = (a, b) => a === b || a.startsWith(b === sep ? sep : b + sep);
  const fits = listening.filter(({ pid, port }) => { const at = folders.get(pid); return at && (within(at, home) || (ports.includes(port) && within(home, at))); });
  for (const port of new Set(fits.map((l) => l.port).sort((a, b) => ports.includes(b) - ports.includes(a)))) if (await answers(`http://localhost:${port}/`)) return `http://localhost:${port}/`;
  return null;
}

// Runs one script of its package.json, as a terminal in that folder would, until it gives an address.
async function launch(folder, pack, manager, script, signal) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== "NODE_ENV" && !/^npm_/i.test(k)));   // what the studio was started with is not meant for it
  env.PATH = env.PATH.split(":").filter((p) => !/node_modules\/\.bin$|node-gyp-bin$/.test(p)).join(":");
  const child = tied(manager, ["run", script], { cwd: folder, env: { ...env, BROWSER: "none", NO_COLOR: "1" } }), command = `${manager} run ${script}`;
  let said = "", code = null, looked = performance.now();
  const hear = (d) => { said = (said + d.toString().replace(/\x1b\[[\d;?]*[A-Za-z]/g, "")).slice(-20000); };
  child.stdout.on("data", hear); child.stderr.on("data", hear);
  child.on("error", (e) => { hear(e.message); code ??= -1; }); child.on("exit", (c) => { code ??= c ?? -1; started.delete(folder); });
  const lines = () => said.split(/[\r\n]+/).map((l) => l.trimEnd()).filter((l) => l.trim() && !/^npm (error|ERR!)( A complete log|$)/.test(l)).slice(-WRITTEN);
  const missing = lacks(folder, pack), began = performance.now(), refused = new Set();
  try {
    while (performance.now() - began < PATIENCE) {
      signal.throwIfAborted();
      for (const [address] of said.matchAll(/https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\])(?::\d+)?(?:\/[^\s"'<>)\]]*)?/g)) {
        const url = address.replace(/\/\/(0\.0\.0\.0|\[::\])/, "//localhost");
        if (URL.canParse(url) && !refused.has(url)) { if (await answers(url)) { if (code === null) started.set(folder, url); return { url, stop: child.stop }; } refused.add(url); setTimeout(() => refused.delete(url), 2000); }
      }
      if (said.includes(`exec: ${manager}: not found`)) throw trouble(`This project needs ${manager}, which isn’t on this computer`, "Install it, then try again. Or start the site yourself and use its address.");
      if (code !== null) throw trouble(`${command} stopped`, missing ? `Its packages aren’t installed. Run ${manager} install in that folder, then try again.` : "Its last lines say why. Fix that, then try again.", lines());
      if (performance.now() - looked > 3000) {   // some only say "listening", or nothing
        const there = await serverOf(folder, pack.scripts[script], signal);
        if (there) return { url: there, stop: child.stop };
        looked = performance.now();
      }
      await wait(200);
    }
    throw trouble(`${command} gives no address`, "It has run for two minutes and there is no page to open. Start the site yourself, then use its address.", lines());
  } catch (e) { child.stop(); throw e; }
}
const lacks = (folder, pack) => Object.keys({ ...pack.dependencies, ...pack.devDependencies }).length > 0 && !hasPackages(folder);
function hasPackages(folder) {
  for (let at = folder; ; at = dirname(at)) {
    if (existsSync(join(at, "node_modules")) || existsSync(join(at, ".pnp.cjs"))) return true;
    if (existsSync(join(at, ".git")) || at === homedir() || at === dirname(at)) return false;
  }
}
