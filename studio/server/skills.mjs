// Puts the skills that come with this version where an agent looks for them. A folder of the same name that is not as it was
// put there belongs to the person: they have changed it, or have it from somewhere else. It stays as it is.
import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { KEPT, ROOT } from "./where.mjs";

const OURS = join(ROOT, "skills"), NOTED = join(KEPT, "skills.json");   // NOTED: what was put in each place

async function markOf(dir) {   // of all that is in a folder. Null where there is none
  const files = await readdir(dir, { recursive: true, withFileTypes: true }).catch((e) => { if (e.code === "ENOENT") return null; throw e; });
  if (!files) return null;
  const paths = files.filter((f) => f.isFile() && f.name !== ".DS_Store").map((f) => join(f.parentPath, f.name)).sort(), mark = createHash("sha256");
  for (const path of paths) mark.update(`${path.slice(dir.length)}\0`).update(await readFile(path)).update("\0");
  return mark.digest("hex");
}

// Gives the names of those that stayed as they were.
export async function teach(folder) {
  const noted = await readFile(NOTED, "utf8").then(JSON.parse).catch(() => ({})), kept = [];
  await mkdir(folder, { recursive: true });
  for (const { name } of (await readdir(OURS, { withFileTypes: true })).filter((f) => f.isDirectory())) {
    const from = join(OURS, name), to = join(folder, name), fresh = `${to}.new`, [mine, there] = await Promise.all([markOf(from), markOf(to)]);
    if (there && there !== mine && there !== noted[to]) { kept.push(name); continue; }
    if (there !== mine) {   // all of it at once, so that nothing is left half done
      await rm(fresh, { recursive: true, force: true });
      await cp(from, fresh, { recursive: true });
      await rm(to, { recursive: true, force: true });
      await rename(fresh, to);
    }
    noted[to] = mine;
  }
  await mkdir(KEPT, { recursive: true });
  await writeFile(NOTED, JSON.stringify(noted, null, 2) + "\n");
  return kept;
}
