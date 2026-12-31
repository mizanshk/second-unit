// Adds the film tools and the filmmaking skills to the agents on this computer, says what is missing for filming, and opens the studio.
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { studioFor } from "./finding.mjs";
import { filmFirst, typedAddress } from "./first.mjs";
import { inPath, missing } from "./needs.mjs";
import { starts, typed } from "./running.mjs";
import { teach } from "./skills.mjs";
import { KNOWS } from "./tools/all.mjs";
import { VERSION } from "./where.mjs";

const run = promisify(execFile), NAME = "second-unit", FIRST = "Make a video of this project with Second Unit";
// where: besides the places a terminal looks in. skills: the folder it reads them from. again: what makes room for the new one where it refuses a name it has.
const AGENTS = [
  { name: "Claude Code", program: "claude", where: [".local/bin/claude", ".claude/local/claude"], skills: join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "skills"), again: ["mcp", "remove", "--scope", "user", NAME], add: ["mcp", "add", "--scope", "user", NAME, "--"] },
  { name: "Codex", program: "codex", where: [], skills: join(homedir(), ".agents", "skills"), add: ["mcp", "add", NAME, "--"] },
];

export async function install({ only, address }) {   // address: of a page to film right away
  const say = (...lines) => console.log(lines.map((l) => (l ? `  ${l}` : "")).join("\n")), by = starts();
  say("", `Second Unit ${VERSION}`, "");
  if (only) return say(...AGENTS.flatMap(({ name, program, add }) => [`${name}:`, typed([program, ...add, ...by]), ""]), "Any other agent that takes MCP servers:", typed(by), "");

  let named = null;
  try { named = address === undefined ? null : typedAddress(address); } catch (e) { say(e.message, ""); process.exit(1); }

  let found = 0;
  for (const { name, program, where, skills, again, add } of AGENTS) {
    const path = await inPath(program) ?? (await Promise.all(where.map((p) => run(join(homedir(), p), ["--version"]).then(() => join(homedir(), p), () => null)))).find(Boolean);
    if (!path) continue;
    found++;
    const put = () => run(path, [...add, ...by]);
    let gone = false;
    try {   // the old one only goes when it is in the way, so that nobody is left without
      await put().catch(async (e) => { if (!again || !/exists/i.test(`${e.stderr}${e.stdout}`)) throw e; await run(path, again); gone = true; await put().catch(put); });
      say(`Added the video tools to ${name}.`);
    } catch (e) { say(`Couldn’t add the video tools to ${name}. It said: ${(e.stderr || e.message).trim().split("\n").at(-1)}`, ...(gone ? ["The old ones had to go first, so it has none now."] : []), "Add them by hand:", typed([program, ...add, ...by])); continue; }
    try {
      const kept = await teach(skills);
      say(kept.length ? `Your ${kept.join(" and ")} skill in ${skills} is different from the one that comes with Second Unit, so it stays as it is. To get the new one, move yours out of there and type this again.` : `Added the video skills to ${name}.`);
    } catch (e) { say(`Couldn’t add the video skills to ${name}: ${e.message}`); }
  }
  if (!found) say("No Claude Code or Codex found in this terminal. Add the video tools to your agent by hand, as an MCP server:", typed(by));

  const lacks = await missing();
  for (const { what, why, how } of lacks) say("", `${what} is missing. ${why} ${how.startsWith("http") ? "Get it at" : "Install it with"}:`, how);
  if (named && lacks.length) { say("", `Nothing was recorded yet. Once ${lacks.length > 1 ? "they’re" : "it’s"} there, type this again.`, ""); process.exit(1); }

  say("", "Opening the studio…");
  const studio = await studioFor({ needs: KNOWS }), film = named && await filmFirst(studio, named, say);
  if (named && !film) { say(""); process.exit(1); }
  const page = `http://127.0.0.1:${studio.port}${film ?? "/videos/"}`;
  await run("open", [page]).catch(() => {});
  say(page, "", ...(film ? ["This is a first take, to try the controls on.", ""] : []), `${film ? "For the real video, start" : "Now start"} a new session with your agent, in the folder of your project, and say:`, FIRST, "");
  process.exit();
}
