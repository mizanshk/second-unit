// Start the studio, on one film or on the start screen with all of them.
//   npm run studio -- [films/my-film] [--port 7424] [--dev] [--idle 30]
//   --dev is for working on the studio itself: what changes in its code shows at once, and what was being done stays
//   --idle ends it by itself after so many minutes in which no page was open, no agent used it and nothing was under way
import { createServer } from "node:http";
import { dirname, extname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { endWhenAsked, runAgain } from "./again.mjs";
import { first, pageFiles, vite } from "./built.mjs";
import { studio } from "./server/films.mjs";
import { PORT } from "./server/running.mjs";
import { inParts, TYPES } from "./server/serve.mjs";

const { values: arg, positionals } = parseArgs({ allowPositionals: true, options: { port: { type: "string" }, dev: { type: "boolean", default: false }, idle: { type: "string" } } });
if (positionals.length > 1) { console.error("usage: npm run studio -- [video folder] [--port 7424] [--dev]"); process.exit(2); }

let port = Number(arg.port ?? PORT);
async function listen(server) {   // on the port that was named, else on the first that is free
  for (;;) try { return await new Promise((ok, no) => server.once("error", no).listen(port, "127.0.0.1", ok)); } catch (e) {
    if (e.code === "EADDRINUSE" && !arg.port) { port++; continue; }
    console.error(e.code === "EADDRINUSE" ? `Port ${port} is already in use. Add --port with another number.` : e.message); process.exit(1);
  }
}
const film = positionals[0] && resolve(positionals[0]);
// While the studio is worked on, a page can load just as its server ends to begin again. It loads once more when there is one.
const late = { name: "second-unit-late", transformIndexHtml: () => [{ tag: "script", injectTo: "head-prepend", children: `addEventListener("error", (e) => { if (e.target.tagName !== "SCRIPT") return; const again = () => fetch(location.href).then(() => location.reload(), () => setTimeout(again, 300)); again(); }, true);` }] };

if (arg.dev && !process.send) {
  if (!arg.port) { const first = createServer(); await listen(first); await new Promise((ok) => first.close(ok)); }   // it keeps the port each time it begins again
  runAgain(import.meta.filename, [...process.argv.slice(2), ...(arg.port ? [] : ["--port", String(port)])]);
} else if (arg.dev) {
  const [{ createServer: createDevServer }, { default: react }] = await Promise.all([import("vite"), import("@vitejs/plugin-react")]);
  const api = studio(port, film), server = await createDevServer({
    ...vite, plugins: [react(), first, late, { name: "second-unit-film", configureServer(s) { s.middlewares.use(api); }, transformIndexHtml: (html, { originalUrl }) => api.inPage(html, originalUrl) }],
    server: { host: "127.0.0.1", port, strictPort: true, fs: { allow: [dirname(import.meta.dirname)] } },
    optimizeDeps: { include: ["react", "react-dom/client", "react/jsx-dev-runtime", "three"] },
  });
  await server.listen();
  endWhenAsked(api.busy);
  up(api);
} else {
  // It has its port from the start, and whoever comes while the page is still being built waits for it.
  const { promise: built, resolve: open } = Promise.withResolvers(), server = createServer((req, res) => built.then((answer) => answer(req, res)));
  await listen(server);
  // The page is built once, in memory, so nothing but the person using it ever reloads it.
  const files = await pageFiles(), api = studio(port, film);
  const page = async (req, res, asked) => {
    const { pathname } = new URL(req.url, "http://x"), name = pathname === "/" ? "/index.html" : pathname, found = files.get(name), file = found && name === "/index.html" ? Buffer.from(await api.inPage(String(found), asked)) : found;
    if (!file) return res.writeHead(404).end();
    inParts(req, res, { "content-type": TYPES[extname(name)] ?? "application/octet-stream", "cache-control": file === found ? "no-cache" : "no-store" }, file.length, (from, to) => res.end(file.subarray(from, to + 1)));
  };
  open((req, res) => { const asked = req.url; api(req, res, () => page(req, res, asked)); });
  if (arg.idle) endAlone(server, api.busy, Number(arg.idle) * 60e3);
  up(api);
}
// An open page and an agent that is there both keep a connection.
function endAlone(server, busy, after) {
  let used = Date.now();
  server.on("connection", () => { used = Date.now(); });
  setInterval(() => server.getConnections((_, count) => { if (count || busy()) used = Date.now(); else if (Date.now() - used > after) process.exit(); }), Math.min(after / 5, 60e3));
}
function up(api) { api.up(); console.log(`Second Unit: http://127.0.0.1:${port}${film ? `  (${film})` : ""}`); }
