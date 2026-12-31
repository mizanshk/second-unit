// Where things lie. In the project itself the films are a part of it. In a package that was installed nothing of the
// person's may lie, as the next version takes its place: films are with their other videos then, the rest with what apps keep.
import { readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join, sep } from "node:path";

process.env.PATH = [...new Set([...(process.env.PATH ?? "").split(":").filter(Boolean), "/opt/homebrew/bin", "/usr/local/bin"])].join(":");   // where ffmpeg is on most Macs. An app that starts an agent doesn’t always know
export const ROOT = realpathSync(join(import.meta.dirname, "..", "..")), INSTALLED = ROOT.split(sep).includes("node_modules");
export const VERSION = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version;
export const CODE = INSTALLED ? `second-unit@${VERSION}` : ROOT;   // whose code runs. The same package can lie in two folders, as npx has one for each way of asking for it
export const KEPT = join(homedir(), "Library", "Application Support", "Second Unit");
export const FILMS = INSTALLED ? join(homedir(), "Movies", "Second Unit") : join(ROOT, "films");
export const BROWSER = INSTALLED ? join(KEPT, "browser") : join(ROOT, ".browser");
export const RUNNING = process.env.SECOND_UNIT_RUNNING || join(KEPT, "running");   // tests have one of their own
