// Start a new film from a web page, and open it in the studio.
//   npm run new -- <web address or .html file> [name] [--scroll 800] [--seconds 5]
//   --scroll   how far down the page to go first, in px
//   --seconds  how long to film the page while it moves. Without it: 5 s if something on the page moves, else one picture
import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { fileAddress, look, makeFilm, readAddress, slug } from "./server/make.mjs";
import { FILMS } from "./server/where.mjs";

const { values: arg, positionals: [address, called] } = parseArgs({ allowPositionals: true, options: { scroll: { type: "string", default: "0" }, seconds: { type: "string" }, "no-open": { type: "boolean", default: false } } });
const stop = (why) => { console.error(why); process.exit(1); };
if (!address) stop("usage: npm run new -- <web address> [name] [--scroll 800] [--seconds 5]");
const scroll = Number(arg.scroll), seconds = arg.seconds === undefined ? undefined : Number(arg.seconds);
if (!Number.isFinite(scroll) || seconds !== undefined && !(seconds > 0)) stop("--scroll and --seconds need a number.");
const name = called && slug(called);
if (name && existsSync(join(FILMS, name))) stop(`There is already a video in films/${name}. Give this one another name: npm run new -- ${address} my-film`);

const say = (what) => console.log(what);
let film;
try {
  const { url, path } = existsSync(address) ? { path: address } : readAddress(address);
  if (path && statSync(path, { throwIfNoEntry: false })?.isDirectory()) stop("That is a folder. Give the address of a page or an HTML file, or run npx second-unit with that folder.");
  const seen = await look(url ?? fileAddress(path), { scroll, say });
  if (seconds === undefined && !seen.moves) say("Nothing on the page moves, so one sharp picture is enough");
  film = await makeFilm(seen, { name: name || seen.name, scroll, seconds, say });
} catch (e) { stop(e.trouble ? e.message : `The video couldn’t be made: ${e.message}`); }
const root = dirname(import.meta.dirname), short = `films/${basename(film)}`;
console.log(`Made ${short}. To open it again later: npm run studio -- ${short}`);
if (arg["no-open"]) process.exit();

const studio = spawn(process.execPath, ["studio/start.mjs", film], { cwd: root, stdio: ["ignore", "pipe", "inherit"] });
studio.stdout.once("data", (said) => { process.stdout.write(said); console.log("Keep this window open while you work. Ctrl+C stops the studio."); spawn("open", [/http:\S+/.exec(said)[0]]); });
