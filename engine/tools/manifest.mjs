// List which plate frames repeat earlier ones, so the stage can keep a texture it has already uploaded.
//   node engine/tools/manifest.mjs films/my-film/public/plates/page      (run after every capture)
// Writes <dir>/frames.json: for each frame, the index of the first frame with the same bytes.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir) { console.error("usage: node engine/tools/manifest.mjs <plate folder>"); process.exit(2); }
const seen = new Map();
const frames = readdirSync(dir).filter((f) => /^f\d{5}\.png$/.test(f)).sort().map((f, i) => {
  const hash = createHash("sha256").update(readFileSync(join(dir, f))).digest("hex");
  if (!seen.has(hash)) seen.set(hash, i);
  return seen.get(hash);
});
writeFileSync(join(dir, "frames.json"), JSON.stringify(frames));
console.log(`${frames.length} frames, ${seen.size} distinct, ${frames.filter((f, i) => i && f !== frames[i - 1]).length} changes`);
