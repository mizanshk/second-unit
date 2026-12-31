// How an agent's own process gets to a studio: one that runs already or, when there is none, one that it starts for all.
import { spawn } from "node:child_process";
import { timingSafeEqual } from "node:crypto";
import { closeSync, constants, mkdirSync, openSync, readFileSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
import { errorLine } from "./render.mjs";
import { nonce, others, proof, running } from "./running.mjs";
import { ROOT, RUNNING } from "./where.mjs";

const STARTS = 90e3, BACK = 10e3, ANSWERS = 10e3, IDLE = 30;   // ms: to come up, for one that begins again with new code, to say who it is; minutes until it ends by itself
const ALONE = 0x20;   // O_EXLOCK, which Node has no name for: whoever has the file open so is the only one, and it is let go of however that process ends
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Not fetch: that gives up after five minutes of silence, and filming can take longer.
export function send({ port, key }, path, { method = "GET", headers, body, patience, signal, line } = {}) {   // line: hears each line of an answer that comes bit by bit
  return new Promise((ok, no) => {
    const req = request({ host: "127.0.0.1", port, path, method, signal, headers: { ...(key && { authorization: `Bearer ${key}` }), ...(body && { "content-type": "application/json" }), ...headers } }, (res) => {
      let text = "", heard = 0;
      res.setEncoding("utf8").on("data", (d) => { text += d; for (let end; line && (end = text.indexOf("\n", heard)) >= 0; heard = end + 1) line(text.slice(heard, end)); }).on("end", () => ok({ status: res.statusCode, text })).on("error", no);
    });
    if (patience) req.setTimeout(patience, () => req.destroy(new Error("no answer")));
    req.on("error", no).end(body && JSON.stringify(body));
  });
}
async function isIt({ port, key }) {   // whether the one that answers there is the one that wrote the file. It is not told the key for that
  const asked = nonce(), answer = await send({ port }, `/api/who?${asked}`, { patience: ANSWERS }).catch(() => null), is = Buffer.from(answer?.text ?? ""), should = Buffer.from(proof(key, asked));
  return is.length === should.length && timingSafeEqual(is, should);
}

// needs: what its tools have to know. film: one with a page that shows it comes first, as only that page knows what is not
// saved yet; then the one that was used before. When that page is of a studio with other tools, no second one opens the film
// beside it.
async function find({ needs, film, before }) {
  for (const end = Date.now() + BACK; ; await wait(250)) {
    const there = running(), all = there.filter((s) => needs.every((n) => s.knows?.includes(n))), shows = (s) => !!film && !!s.films?.includes(film), rank = (s) => (shows(s) ? 2 : 0) + (s.key === before ? 1 : 0);
    if (!all.some(shows)) for (const s of [...there, ...others()].filter(shows)) if (await isIt(s)) throw new Error("The video is open in a page of another version of the studio than this session has. Ask the person to save the video and close that page, then try again");
    for (const s of all.sort((a, b) => rank(b) - rank(a))) if (await isIt(s)) return s;
    if (!all.some((s) => s.dev) || Date.now() > end) return null;
  }
}

export async function studioFor(want) {
  const there = await find(want);
  if (there) return there;
  mkdirSync(RUNNING, { recursive: true, mode: 0o700 });
  let lock;   // two sessions may need one at the same moment. The second waits until the first has it, and then finds it
  for (const end = Date.now() + STARTS; lock === undefined; ) try { lock = openSync(join(RUNNING, "starting"), constants.O_RDWR | constants.O_CREAT | constants.O_NONBLOCK | ALONE, 0o600); } catch (e) { if (e.code !== "EAGAIN" || Date.now() > end) throw e; await wait(150); }
  try { return await find(want) ?? await start(want); } finally { closeSync(lock); }
}
async function start({ needs }) {
  const log = join(RUNNING, "studio.log"), out = openSync(log, "w", 0o600), child = spawn(process.execPath, [join(ROOT, "studio", "start.mjs"), "--idle", String(IDLE)], { cwd: ROOT, detached: true, stdio: ["ignore", out, out] });
  let over = false;
  child.on("error", () => { over = true; }); child.on("exit", () => { over = true; });
  closeSync(out); child.unref();
  for (const end = Date.now() + STARTS; !over && Date.now() < end; await wait(100)) {
    const it = running().find((s) => s.pid === child.pid);
    if (!it || !await isIt(it)) continue;
    if (needs.every((n) => it.knows?.includes(n))) return it;
    child.kill();
    throw new Error("The studio has other tools by now than this session was started with. Ask the person to start a new session");   // it runs what is on the disk, this process what was there when it began
  }
  if (!over) child.kill();
  throw new Error(`The studio didn’t start${over ? `: ${errorLine(readFileSync(log, "utf8").split("\n")) ?? "it says nothing about why"}` : ` within ${STARTS / 1000} seconds. The computer may be very busy; try again in a moment`}. All it said is in ${log}`);
}
