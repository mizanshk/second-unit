// What has to be on the computer besides the studio, for whoever installs it and for an agent that is about to film.
import { access, constants } from "node:fs/promises";
import { join } from "node:path";

const there = (path, how) => access(path, how).then(() => true, () => false);
export const inPath = async (name, path = process.env.PATH) => { for (const dir of path.split(":").filter(Boolean)) if (await there(join(dir, name), constants.X_OK)) return join(dir, name); return null; };
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";   // the only place it is started from

// What is missing: { what, why, how }, how being a command where there is one.
export async function missing(path) {
  const chrome = await there(CHROME, constants.X_OK), ffmpeg = await inPath("ffmpeg", path) && await inPath("ffprobe", path);
  return [...(chrome ? [] : [{ what: "Google Chrome", why: "It records the pages.", how: "https://www.google.com/chrome" }]), ...(ffmpeg ? [] : [{ what: "ffmpeg", why: "It makes the pictures and the videos.", how: await inPath("brew", path) ? "brew install ffmpeg" : "https://ffmpeg.org/download.html" }])];
}
