// Files for a browser: a site that is only a folder of pages, and the parts in which a browser asks for a video.
import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, sep } from "node:path";
import { pipeline } from "node:stream";

export const TYPES = { ".html": "text/html", ".htm": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".xml": "text/xml", ".txt": "text/plain", ".wasm": "application/wasm", ".pdf": "application/pdf",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif", ".gif": "image/gif", ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf",
  ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".ogg": "audio/ogg" };

// A browser asks for a video in parts, and can't jump in it otherwise. give(from, to) writes those bytes, both included.
export function inParts(req, res, headers, size, give) {
  const part = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
  if (!part) { res.writeHead(200, { ...headers, "accept-ranges": "bytes", "content-length": size }); return size ? give(0, size - 1) : res.end(); }
  const from = Number(part[1]), to = Math.min(Number(part[2] || Infinity), size - 1);
  if (from > to) return res.writeHead(416, { "content-range": `bytes */${size}` }).end();
  res.writeHead(206, { ...headers, "content-range": `bytes ${from}-${to}/${size}`, "content-length": to - from + 1 });
  give(from, to);
}

// Sends a file, or a part of it. When it can't be read the answer ends there, and when nobody waits for it any more it is closed.
export const pour = (path, res, part) => pipeline(createReadStream(path, part), res, () => {});
// A file in a folder, or null. A link in it can lead anywhere on this computer, so it is where the file really lies that counts.
export async function fileIn(folder, path) {
  const [top, real] = await Promise.all([folder, path].map((p) => realpath(p).catch(() => null)));
  if (!top || !real?.startsWith(top + sep) || /[/\\]\./.test(real.slice(top.length))) return null;
  const info = await stat(real).catch(() => null);
  return info?.isFile() ? { path: real, size: info.size, mtimeMs: info.mtimeMs } : null;
}
// The address of a folder's pages, for as long as the studio runs. /about finds about.html, as on most hosts.
export async function serveFolder(folder) {
  const fileAt = (path) => fileIn(folder, path);
  let hosts = [];
  const server = createServer(async (req, res) => {
    if (!hosts.includes(req.headers.host)) return res.writeHead(403).end();   // another site can point its own name at this computer, and would then read along
    try {
      const { pathname, search } = new URL(req.url, "http://x"), asked = decodeURIComponent(pathname);
      if (/[/\\]\./.test(asked) || asked.includes("\0")) return res.writeHead(404).end();   // no page needs what a folder hides, like its keys and its history, nor what lies above it
      const at = join(folder, asked.replaceAll("/", sep)), file = asked.endsWith("/") ? await fileAt(join(at, "index.html")) : await fileAt(at) ?? await fileAt(`${at}.html`);
      if (!file) return !asked.endsWith("/") && await fileAt(join(at, "index.html")) ? res.writeHead(302, { location: `${pathname}/${search}` }).end() : res.writeHead(404).end();
      const type = TYPES[extname(file.path).toLowerCase()] ?? "application/octet-stream";
      inParts(req, res, { "content-type": /^text\/|script|json/.test(type) ? `${type}; charset=utf-8` : type, "cache-control": "no-cache" }, file.size, (start, end) => { if (req.method === "HEAD") return res.end(); pour(file.path, res, { start, end }); });
    } catch { if (!res.headersSent) res.writeHead(400).end(); }
  });
  await new Promise((ok, no) => server.once("error", no).listen(0, "127.0.0.1", ok));
  const { port } = server.address();
  hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  return `http://127.0.0.1:${port}/`;
}
