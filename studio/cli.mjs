#!/usr/bin/env node
// What a person types once: "npx second-unit". It gives their agents the film tools and opens the studio. Typed again, or
// for a newer version, it does the same and nothing twice.
//   second-unit            all of that
//   second-unit <address>  all of that, and a first take of that page to try the controls on
//   second-unit connect    only how to add the film tools by hand
//   second-unit mcp        what an agent starts by itself, to talk to the studio
const [major] = process.versions.node.split(".").map(Number);
if (major < 22) { console.error(`Second Unit needs Node 22 or newer. This is Node ${process.versions.node}.\nGet it at https://nodejs.org`); process.exit(1); }
const [what] = process.argv.slice(2), address = what !== undefined && what !== "" && !["mcp", "connect", "help"].includes(what) && !what.startsWith("-");
if (what === "mcp") await import("./mcp.mjs");
else if (what === undefined || what === "connect" || address) await (await import("./server/install.mjs")).install({ only: what === "connect", ...(address && { address: what }) }).catch((e) => { console.error(`\n  ${e.message}\n`); process.exit(1); });
else { console.log("npx second-unit            adds the video tools to your agent and opens the studio\nnpx second-unit <address>  also films that page, like yoursite.com, localhost:3000 or . for this folder\nnpx second-unit connect    shows how to add them by hand"); process.exit(/^(-h|--help|help)$/.test(what) ? 0 : 2); }
