// The film tools for an agent outside the studio, such as Claude Code or Codex. It starts this program by itself, one for
// each session, and talks to it line by line. This holds the session's film, remembers it for the project folder the session
// works in, and hands every call on to a studio, which it starts when none runs. cli.mjs says how it is added.
import { randomUUID } from "node:crypto";
import { realpathSync } from "node:fs";
import { request } from "node:http";
import { homedir } from "node:os";
import { createInterface } from "node:readline";
import { hello } from "./server/mcp.mjs";
import { send, studioFor } from "./server/finding.mjs";
import { filmOf, remember } from "./server/running.mjs";
import { FILMLESS, KNOWS, TOOLS } from "./server/tools/all.mjs";

const me = randomUUID(), folder = realpathSync(process.cwd()), project = ["/", realpathSync(homedir())].includes(folder) ? null : folder;   // null: a session that was started in no folder of its own
let film = project && filmOf(project), held = null;   // held: the key of the studio that knows this session is there

const who = () => encodeURIComponent(JSON.stringify({ id: me, project, film }));
const wrong = (words) => ({ content: [{ type: "text", text: words }], isError: true });
async function call(params, signal) {
  if (!film && !FILMLESS.has(params.name)) return wrong("No video is open yet. Call open_video. It opens one, or makes one from a page or from this project.");
  try {
    const studio = await studioFor({ needs: KNOWS, film, before: held }), path = FILMLESS.has(params.name) ? "/mcp" : `/videos/${encodeURIComponent(film)}/mcp`;
    stay(studio);
    const passOn = (l) => { if (l.includes('"method":"notifications/progress"')) process.stdout.write(`${l}\n`); };
    const { status, text } = await send(studio, path, { method: "POST", signal, line: passOn, headers: { "x-agent": who() }, body: { jsonrpc: "2.0", id: 1, method: "tools/call", params } });
    if (status !== 200) return wrong(`The studio answered ${status}. Try again.`);
    const { result, error } = JSON.parse(text.trimEnd().split("\n").at(-1));
    if (error) throw error;
    const { _meta, ...said } = result;
    if (_meta?.film) { film = _meta.film; if (project) remember(project, film); }
    return said;
  } catch (e) { if (e.code < 0) throw e; return wrong(/^E[A-Z]+$|socket hang up/.test(e.code ?? e.message) ? "The studio stopped before it was done. Try again. It starts by itself." : `${e.message}.`); }
}
// For as long as this is open the studio doesn't end by itself, and knows that the session is there.
function stay({ port, key }) {
  if (held === key) return;
  held = key;
  const gone = () => { if (held === key) held = null; };
  request({ host: "127.0.0.1", port, path: "/api/here", headers: { authorization: `Bearer ${key}`, "x-agent": who() } }, (res) => res.resume().on("close", gone)).on("error", gone).end();
}
const methods = { initialize: ({ protocolVersion }) => hello(protocolVersion), ping: () => ({}), "tools/list": () => ({ tools: TOOLS }), "tools/call": call };

const going = new Map(), answer = (what) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...what })}\n`);
createInterface({ input: process.stdin }).on("line", async (line) => {
  if (!line.trim()) return;
  let asked;
  try { asked = JSON.parse(line); } catch { return answer({ id: null, error: { code: -32700, message: "not JSON" } }); }
  const { id, method, params } = asked ?? {};
  if (method === "notifications/cancelled") return going.get(params?.requestId)?.abort();
  if (id === undefined) return;   // a notification wants no answer
  if (!Object.hasOwn(methods, method)) return answer({ id, error: { code: -32601, message: `no method "${method}"` } });
  const stop = new AbortController();
  going.set(id, stop);
  try { answer({ id, result: await methods[method](params ?? {}, stop.signal) }); } catch (e) { answer({ id, error: { code: e.code ?? -32603, message: e.message } }); }
  going.delete(id);
}).on("close", () => process.exit());   // the agent is gone, and with it whatever was begun for it
