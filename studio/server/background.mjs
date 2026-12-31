// The film's background pictures: files in its background/ folder. The page scales a large one down before it sends it.
import { randomUUID } from "node:crypto";
import { constants, copyFile, link, mkdir, readdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { run } from "../../engine/music.mjs";
import { fault, isPictureName } from "./film.mjs";
import { stemOf } from "./music.mjs";

const MOST = 100e6, LONGEST = 6000, OURS = ["storm", "smoke", "silk", "grain"], HERE = join(import.meta.dirname, "..", "backgrounds");   // bytes and px
const KINDS = { png: "png", mjpeg: "jpg", webp: "webp", av1: "avif" }, WRONG = "choose a PNG, JPEG, WebP or AVIF file";
const READ = ["-protocol_whitelist", "file", "-format_whitelist", "png_pipe,jpeg_pipe,webp_pipe,mov"];

export function backgroundsOf(film, inTurn) {
  const folder = join(film, "background");
  async function ready() {
    await mkdir(folder, { recursive: true });
    if (!(await realpath(folder)).startsWith(await realpath(film) + sep)) throw fault(409, "the background folder is outside the video’s folder");
  }

  // What is in the folder, in the order it came in.
  async function list() {
    const names = (await readdir(folder).catch(() => [])).filter(isPictureName), about = await Promise.all(names.map((file) => stat(join(folder, file)).catch(() => null)));
    return names.map((file, i) => ({ file, changed: about[i]?.mtimeMs, came: about[i]?.birthtimeMs })).filter((_, i) => about[i]?.isFile()).sort((a, b) => a.came - b.came);
  }

  // One of ours is copied in, so that the film has all it needs in its own folder.
  async function addOurs(name) {
    if (!OURS.includes(name)) throw fault(404, "no such picture");
    await ready();
    const file = `${name}.webp`;
    await copyFile(join(HERE, file), join(folder, file), constants.COPYFILE_EXCL).catch((e) => { if (e.code !== "EEXIST") throw e; });
    return file;
  }

  // Written under a hidden name until it is known to be a picture, and then named after what it is.
  async function add(req, given) {
    const parts = [];
    let size = 0;
    for await (const c of req) if ((size += c.length) <= MOST) parts.push(c);   // read to the end, or the page would not hear the answer
    if (size > MOST) throw fault(413, "that image is larger than 100 MB");
    const bytes = Buffer.concat(parts), temp = join(folder, `.adding-${randomUUID()}`);
    await ready();
    try {
      await writeFile(temp, bytes, { flag: "wx" });
      let said = "";
      await run("ffprobe", ["-v", "error", ...READ, "-select_streams", "v:0", "-show_entries", "stream=codec_name,width,height", "-of", "csv=p=0", `file:${temp}`], (d) => { said += d; })
        .catch((e) => { if (/isn’t installed/.test(e.message)) throw e; });
      const [codec, w, h] = said.trim().split(","), kind = KINDS[codec];
      if (!kind || !(w > 0 && h > 0)) throw fault(415, `that file can’t be read as an image: ${WRONG}`);
      if (Math.max(w, h) > LONGEST) throw fault(422, `that image is more than ${LONGEST} px on its long side`);
      const stem = stemOf(given, "picture");
      return await inTurn(async () => {
        for (let i = OURS.includes(stem.toLowerCase()) ? 2 : 1; ; i++) {   // the first free name, or the same picture from before
          const free = `${stem}${i > 1 ? `-${i}` : ""}.${kind}`, path = join(folder, free);
          try { await link(temp, path); return free; } catch (e) { if (e.code !== "EEXIST") throw e; }
          if (bytes.equals(await readFile(path).catch(() => Buffer.alloc(0)))) return free;
        }
      });
    } finally { await rm(temp, { force: true }); }
  }
  return { list, add, addOurs };
}
