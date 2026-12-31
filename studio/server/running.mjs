// Where the studios that run now can be reached, for an agent that is started outside of them. Each says it in a file of its
// own, called after its port: whose code it runs, where its films lie, what its tools can do, which films a page shows, and
// the key to it. Beside them lies which film each project folder was on last. Only the person can read any of it.
import { createHash, createHmac, randomBytes } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CODE, FILMS, INSTALLED, ROOT, RUNNING, VERSION } from "./where.mjs";

export const PORT = 7424;   // the port a studio takes when nobody names one, or the next that is free
const OWNER = 0o600;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
export const read = (file) => { try { return { ...JSON.parse(readFileSync(file, "utf8")), at: statSync(file).mtimeMs }; } catch { return null; } };
const studios = () => { try { return readdirSync(RUNNING).filter((f) => /^\d+\.json$/.test(f)).map((f) => ({ file: join(RUNNING, f), port: parseInt(f), ...read(join(RUNNING, f)) })); } catch { return []; } };
export function put(name, what) {   // whole or not at all: a studio that could not be read for a moment would be started twice
  const file = join(RUNNING, name), temp = `${file}.${process.pid}`;
  mkdirSync(RUNNING, { recursive: true, mode: 0o700 });
  rmSync(temp, { force: true });   // so that it has the rights it asks for
  writeFileSync(temp, JSON.stringify(what), { mode: OWNER });
  renameSync(temp, file);
  return file;
}

let own = null;
export function runs(port, about) {   // about: { key, knows, films }
  const dev = !!process.send;   // it ends and begins again whenever its code changes, and the program that sees to that stays
  try {
    if (!own) {
      for (const { file, pid } of studios()) if (!alive(pid)) rmSync(file, { force: true });
      if (!dev) process.on("exit", () => { if (read(own)?.pid === process.pid) rmSync(own, { force: true }); });
    }
    own = put(`${port}.json`, { pid: dev ? process.ppid : process.pid, dev, code: CODE, where: FILMS, ...about });
  } catch { /* then an agent can't find it, and everything else works */ }
}
// Those of this installation, the one where a film was opened last first. A number of a process may be in use again, and
// something else may have the port by now: `proof` tells.
const live = () => studios().filter((s) => s.key && alive(s.pid)).sort((a, b) => b.at - a.at);
export const running = () => live().filter((s) => s.code === CODE);
export const others = () => live().filter((s) => s.code !== CODE && s.where === FILMS);   // of another version, with the same films
// What only who has the key can say. So nobody is given the key, or believed, who doesn't have it already.
export const proof = (key, asked) => createHmac("sha256", key).update(asked).digest("base64url");
export const nonce = () => randomBytes(24).toString("base64url");

// The film a project folder was on last, by the name of its own folder, or null.
const place = (project) => `film-${createHash("sha256").update(project).digest("hex").slice(0, 24)}.json`;
export const filmOf = (project) => { const { film } = read(join(RUNNING, place(project))) ?? {}; return typeof film === "string" ? film : null; };
export const remember = (project, film) => { try { put(place(project), { project, film }); } catch { /* the next session is only told which films there are */ } };

// What an agent starts to get the film tools, in parts. Installed, that is the package by its name and version, so it stays
// the same one until a newer is asked for, and comes back by itself when it was cleared away. In the project it is node, by
// the name that outlives its next update, and the program that finds the studio.
export function starts() {
  if (INSTALLED) return ["npx", "-y", `second-unit@${VERSION}`, "mcp"];
  const own = realpathSync(process.execPath), node = (process.env.PATH ?? "").split(":").map((dir) => join(dir, "node")).find((path) => { try { return realpathSync(path) === own; } catch { return false; } }) ?? own;
  return [node, join(ROOT, "studio", "mcp.mjs")];
}
export const typed = (parts) => parts.map((part) => (/^[\w./@-]+$/.test(part) ? part : `'${part.replaceAll("'", `'\\''`)}'`)).join(" ");   // as in a terminal
