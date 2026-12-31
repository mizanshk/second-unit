// Runs the studio while it is being worked on, and begins it again when the code of its server changes: once nothing is
// going on in it that would be lost. The page takes its own changes in by itself.
import { fork } from "node:child_process";
import { watch } from "node:fs";
import { join } from "node:path";

export function runAgain(program, args) {
  let child = null, up = false, changed = false, timer;
  const begin = () => {
    changed = false;
    child = fork(program, args);
    child.on("message", () => { up = true; });
    child.on("exit", (code) => {
      child = null;
      if (changed) begin();
      else if (!up || !code) process.exit(code);   // it never came up, or was asked to stop
      else console.error("The studio stopped. It begins again with the next change to its code.");
    });
  };
  const change = () => { changed = true; if (child) child.send("again"); else begin(); };
  for (const folder of ["server", "../engine"]) watch(join(import.meta.dirname, folder), { recursive: true }, (_, file) => { if (file?.endsWith(".mjs")) { clearTimeout(timer); timer = setTimeout(change, 150); } });   // a merge writes many files
  for (const [end, code] of [["SIGHUP", 129], ["SIGINT", 130], ["SIGTERM", 143]]) process.on(end, () => { child?.kill(end); process.exit(code); });
  begin();
}

// In the program itself: `busy` says whether something is going on.
export function endWhenAsked(busy) {
  process.on("message", async () => { while (busy()) await new Promise((ok) => setTimeout(ok, 500)); process.exit(); });
  process.on("disconnect", () => process.exit());   // the one that runs it is gone
  process.send("up");
}
