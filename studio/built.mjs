// The studio's page, built. In the project that is done at every start, in memory. A package brings it along: before one
// is packed, "node studio/built.mjs" writes it to studio/dist.
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { INSTALLED } from "./server/where.mjs";

const DIST = join(import.meta.dirname, "dist");
// The browser shows the page once the logo is in it, not empty before that.
export const first = { name: "second-unit-first-picture", transformIndexHtml: { order: "post", handler: (html) => html.replace(/<script type="module"(?=[^>]* src="(?!\/@))/, '$& blocking="render"') } };
export const vite = { root: import.meta.dirname, configFile: false, logLevel: "warn" };

// Each file's address and what is in it. LICENSES.md names the libraries that are in the page, as their licences ask.
export async function pageFiles() {
  if (INSTALLED) return new Map(await Promise.all((await readdir(DIST, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map(async (f) => { const path = join(f.parentPath, f.name); return [`/${relative(DIST, path)}`, await readFile(path)]; })));
  const [{ build }, { default: react }] = await Promise.all([import("vite"), import("@vitejs/plugin-react")]);
  const { output } = await build({ ...vite, plugins: [react(), first], build: { write: false, chunkSizeWarningLimit: 4000, license: { fileName: "LICENSES.md" } } });
  return new Map(output.map((f) => [`/${f.fileName}`, Buffer.from(f.code ?? f.source)]));
}

if (process.argv[1] === import.meta.filename) {
  const files = await pageFiles();
  await rm(DIST, { recursive: true, force: true });
  for (const [name, data] of files) { await mkdir(dirname(join(DIST, name)), { recursive: true }); await writeFile(join(DIST, name), data); }
  await copyFile(join(import.meta.dirname, "src", "assets", "Geist-OFL.txt"), join(DIST, "Geist-OFL.txt"));   // the font asks for that
}
