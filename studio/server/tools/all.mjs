// Every tool an agent has. A file of tools has `tools`, their descriptions, and `does(desk)`, what they do; `filmless` names
// those that need no film. An agent's own process loads them too, to describe them, and it has to start at once: what is
// heavy comes with the desk.
import { fault } from "../film.mjs";

const FILES = await Promise.all(["films", "filming", "reading", "changing", "rendering", "notes"].map((name) => import(`./${name}.mjs`)));   // a new file goes in here

export const TOOLS = FILES.flatMap((f) => f.tools), FILMLESS = new Set(FILES.flatMap((f) => f.filmless ?? []));
export const does = (desk) => {
  const all = Object.assign({}, ...FILES.map((f) => f.does(desk)));
  return Object.fromEntries(Object.entries(all).map(([name, f]) => [name, (given) => { checkNames(name, given); return f(given); }]));
};
// A name that no tool knows would be passed over, and something else done than was meant.
function checkNames(name, given) {
  const known = Object.keys(TOOLS.find((t) => t.name === name)?.inputSchema.properties ?? given), other = Object.keys(given).find((n) => !known.includes(n));
  if (other) throw fault(422, `${name} has no "${other}", ${known.length ? `only ${known.join(", ")}` : "and takes nothing"}. Nothing was done`);
}
// All that these tools can be asked for, by name. So an agent can tell a studio with older code.
export const KNOWS = TOOLS.flatMap(({ name, inputSchema: { properties } }) => [name, ...Object.keys(properties).map((p) => `${name}.${p}`)]);
