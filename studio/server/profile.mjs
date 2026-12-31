// The browser the person signs in with. Its profile lies where git never looks, and only its owner can read it. Nothing of a sign-in is ever written anywhere else, or named in a command line.
import { createHmac, randomBytes } from "node:crypto";
import { constants, existsSync } from "node:fs";
import { chmod, cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { chromium } from "playwright-core";
import { isHere } from "../../engine/capture/open.mjs";
import { put } from "./film.mjs";
import { sweep, unfinished } from "./run.mjs";
import { BROWSER } from "./where.mjs";

// Only tests set this: a folder of their own instead, and no window, but a port through which they can use the page.
export const UNSEEN = process.env.SECOND_UNIT_UNSEEN;
const HOME = UNSEEN || BROWSER, PROFILE = join(HOME, "profile");
const SESSION = "second-unit.json";   // what a browser forgets when it closes, but a sign-in may need; capture.mjs reads it
const OWNER = 0o700, SKIP = /^(Singleton.*|Crashpad|component_crx_cache|(Code |GPU|Shader|GrShader|GraphiteDawn|DawnGraphite|DawnWebGPU)?Cache)$/;
// Nothing is kept for the person that they didn't ask to have kept.
const FIRST = { credentials_enable_service: false, profile: { password_manager_enabled: false }, autofill: { profile_enabled: false, credit_card_enabled: false } };

const own = async (folder) => { await mkdir(folder, { recursive: true, mode: OWNER }); await chmod(folder, OWNER); };
export const sweepProfile = () => sweep(HOME, "replay");

// One at a time: a window has the profile to itself, and a copy is taken when there is none.
let last = Promise.resolve();
function turn(signal) {
  const before = last, { promise, resolve: done } = Promise.withResolvers();
  last = promise;
  return new Promise((ok, no) => {
    signal?.addEventListener("abort", () => no(signal.reason), { once: true });
    before.then(() => { if (signal?.aborted) { done(); no(signal.reason); } else ok(done); });
  });
}

export async function openProfile(args) {
  const done = await turn();
  let context;
  try {
    await own(HOME);
    if (!await stat(PROFILE).catch(() => null)) { await own(join(PROFILE, "Default")); await own(PROFILE); await writeFile(join(PROFILE, "Default", "Preferences"), JSON.stringify(FIRST), { mode: 0o600 }); }
    // Without the bar that says a program is in control: a person is, and it would take the height the page needs.
    const options = { headless: !!UNSEEN, viewport: null, chromiumSandbox: true, handleSIGHUP: false, handleSIGINT: false, handleSIGTERM: false, ignoreDefaultArgs: ["--enable-automation"], args: [...args, ...(UNSEEN ? ["--remote-debugging-port=0", "--screen-info={1920x1300}"] : [])] };
    context = await chromium.launchPersistentContext(PROFILE, { ...options, channel: "chrome" }).catch((e) => { if (/not found/.test(e.message)) return chromium.launchPersistentContext(PROFILE, { ...options, channel: "chromium" }); throw e; });
    context.on("close", done);
    const { cookies = [] } = await readSession();
    if (cookies.length) await context.addCookies(cookies).catch(() => {});
    return context;
  } catch (e) { await context?.close().catch(() => {}); done(); throw e; }
}

const kept = async (file, none) => { try { return JSON.parse(await readFile(file, "utf8")); } catch { return none; } };   // one that is damaged counts as none: signing in again writes it anew
const readSession = () => kept(join(PROFILE, SESSION), {}), OWNERS = 0o600;
// A browser drops the cookies without an end date when it closes, and a tab's own storage with it. Here they last, so that
// the page can be filmed again as the same person.
let keeping = Promise.resolve();
export function keepSession(context, origin, storage) {
  const mine = keeping.then(async () => {
    const { storage: before } = await readSession(), cookies = (await context.cookies()).filter((c) => c.expires === -1);
    await put(join(PROFILE, SESSION), JSON.stringify({ cookies, storage: { ...before, [origin]: storage } }), undefined, OWNERS);
  });
  keeping = mine.catch(() => {});
  return mine;
}

// The sites a person has opened to sign in to, by name alone. Whatever is on one of them is filmed with a copy of the profile.
const SITES = join(HOME, "sites.json"), siteOf = (url) => (isHere(url) ? new URL(url).host : new URL(url).hostname.replace(/^www\./, ""));
const sites = () => kept(SITES, []);
export async function signedIn(url) { const mine = siteOf(url); return !!mine && (await sites()).some((s) => mine === s || mine.endsWith(`.${s}`)); }
export async function signedInTo(url) { await own(HOME); await put(SITES, JSON.stringify([...new Set([...await sites(), siteOf(url)])]), undefined, OWNERS); }

// The recipe of a page says whether it is recorded with these sign-ins. A video can come from someone else, and its recipe
// would then act on a site as the person who opens it. So one that was written here has a seal, made with a key that never
// leaves this computer. It fits that recipe alone: when a part of it is changed, or it was made elsewhere, it is no longer `window: true`.
const KEY = join(HOME, "key");
async function sealOf({ window, ...recipe }) {
  if (!existsSync(KEY)) { await own(HOME); await put(KEY, randomBytes(32), () => !existsSync(KEY), OWNERS); }
  return createHmac("sha256", await readFile(KEY)).update(JSON.stringify(recipe)).digest("base64url");
}
export async function readRecipe(file) {
  const recipe = JSON.parse(await readFile(file, "utf8"));
  return recipe.window ? { ...recipe, window: recipe.window === await sealOf(recipe) || "elsewhere" } : recipe;
}
export const writeRecipe = async (file, recipe) => put(file, `${JSON.stringify(recipe.window === true ? { ...recipe, window: await sealOf(recipe) } : recipe, null, 2)}\n`);

// Films with a copy of the profile, so that nothing the page does while it is filmed can sign the person out, and the
// window can be opened meanwhile. `work` gets the copy's folder, or null when nobody has used the window here yet.
let count = 0;
export async function withCopy(signal, work) {
  const copy = join(HOME, `${unfinished("replay")}-${++count}`);
  try {
    const done = await turn(signal);
    let there;
    try {
      there = await stat(PROFILE).catch(() => null);
      if (there) await own(copy);   // before anything is in it
      if (there) await cp(PROFILE, copy, { recursive: true, mode: constants.COPYFILE_FICLONE, filter: (path) => !SKIP.test(basename(path)) || path.includes("Service Worker") });
    } finally { done(); }
    return await work(there ? copy : null);
  } finally { await rm(copy, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
}
