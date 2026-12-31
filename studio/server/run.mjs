// Programs the studio starts. None of them outlives it.
import { spawn } from "node:child_process";
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { errorLine } from "./render.mjs";

// A small shell beside the program waits on a pipe. When the studio lets go of it, or is gone, however that came about,
// it takes the program down with everything that one started.
const BESIDE = 'exec 3<&0; (cat <&3 >/dev/null 2>&1; kill -TERM 0) & exec "$@" </dev/null 3<&-';
// `told`: it reads what it is told from its fourth pipe, child.stdio[4], as the first one is taken.
export function tied(command, args, { told, ...options } = {}) {
  const child = spawn("/bin/sh", ["-c", BESIDE, "sh", command, ...args], { ...options, detached: true, stdio: ["pipe", "pipe", "pipe", ...(told ? ["ignore", "pipe"] : [])] });
  child.stdin.on("error", () => {});
  child.on("exit", () => child.stdin.end());
  child.stop = () => {
    child.stdin.end();
    setTimeout(() => { try { process.kill(-child.pid, "SIGKILL"); } catch { /* it went by itself */ } }, 3000).unref();
  };
  return child;
}

// Runs one of the project's own programs to its end.
export async function run(args, { signal, quiet = false } = {}) {   // quiet: it makes room for whatever else the computer is doing
  signal?.throwIfAborted();
  const child = tied(...(quiet ? ["/usr/bin/nice", ["-n", "10", process.execPath, ...args]] : [process.execPath, args]), { cwd: join(import.meta.dirname, "..", "..") });
  let said = "";
  child.stdout.resume(); child.stderr.on("data", (d) => { said = (said + d).slice(-4000); });
  signal?.addEventListener("abort", child.stop);
  const code = await new Promise((ok) => { child.on("error", () => ok(-1)); child.on("close", ok); });
  signal?.removeEventListener("abort", child.stop);
  signal?.throwIfAborted();
  if (code) throw new Error(/^\w+\.\w+: (.+)/m.exec(said)?.[1] ?? errorLine(said.split("\n")) ?? `${args[0]} stopped (${code})`);   // the browser's own words first
}

// Work in progress carries the number of the studio doing it. What a studio that is gone left behind goes.
export const unfinished = (name) => `${name}-${process.pid}`;
export function sweep(folder, name) {
  let there = [];
  try { there = readdirSync(folder); } catch { /* nothing to sweep */ }
  for (const f of there) {
    const pid = f.startsWith(`${name}-`) && /^\d+/.exec(f.slice(name.length + 1))?.[0];
    if (!pid) continue;
    try { process.kill(Number(pid), 0); } catch (e) { if (e.code === "ESRCH") rmSync(join(folder, f), { recursive: true, force: true }); }
  }
}
