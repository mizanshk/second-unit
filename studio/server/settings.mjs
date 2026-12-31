// What the person chose for every film: where renders are saved, the quality they start with, and whether they say what they were made with. It lies with what the
// running studios say of themselves (running.mjs), so every studio of theirs goes by it.
import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { join } from "node:path";
import { fault, short } from "./film.mjs";
import { put, read } from "./running.mjs";
import { INSTALLED, RUNNING, VERSION } from "./where.mjs";

const NAME = "settings.json", QUALITIES = ["low", "medium", "high"];
export function settings() {   // renders: a folder's whole path, or null for each film's own
  const { quality, renders, tag } = read(join(RUNNING, NAME)) ?? {};
  return { quality: QUALITIES.includes(quality) ? quality : "medium", renders: typeof renders === "string" ? renders : null, tag: tag !== false };
}
export function change(given) {
  const next = { ...settings(), ...given };
  if (!QUALITIES.includes(next.quality)) throw fault(422, "unknown quality");
  if (typeof next.tag !== "boolean") throw fault(422, "the tag is on or off");
  put(NAME, next);
}
export const forPage = () => { const { renders, ...all } = settings(); return { ...all, renders: renders && short(renders), version: VERSION, installed: INSTALLED }; };

// The newest version there is, or null when this is it. Nobody is asked before the person does.
export async function newer() {
  const from = (process.env.npm_config_registry || "https://registry.npmjs.org").replace(/\/$/, "");   // where their npm gets its packages
  const answer = await fetch(`${from}/second-unit/latest`, { signal: AbortSignal.timeout(10e3) }).catch(() => null), { version } = answer?.ok ? await answer.json() : {};
  if (!version) throw fault(502, "the npm registry doesn’t answer");
  const [there, here] = [version, VERSION].map((v) => v.split(/[.-]/).map(Number)), i = [0, 1, 2].find((n) => there[n] !== here[n]);
  return i !== undefined && there[i] > here[i] ? version : null;
}

// The folder a render goes to, once it is sure that it can.
export async function rendersFolder(own) {
  const { renders } = settings();
  if (!renders) return own;
  if (!(await stat(renders).catch(() => null))?.isDirectory()) throw fault(409, "the renders folder was moved or deleted. Choose another one in Settings");
  await access(renders, constants.W_OK).catch(() => { throw fault(409, "the renders folder can’t be written to. Choose another one in Settings"); });
  return renders;
}
