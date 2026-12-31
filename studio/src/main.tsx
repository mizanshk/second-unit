import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "./styles.css";
import "./logo.css";
import "./page";
import "./pinch";
import { App } from "./App";
import { followPictures } from "./background/picture";
import { watchFocus } from "./focus";
import { bindKeys } from "./keys";
import { followSongs } from "./music/song";
import { followSound } from "./music/sound";
import { boot } from "./stage";
import { Start } from "./start/Start";

const page = document.getElementById("root")!, root = createRoot(page, { onUncaughtError: (e) => {   // nothing is left on the page then, so this is drawn without React
  console.error(e);
  page.innerHTML = '<div class="app"><main class="missing panel"><div class="nothing"><i class="prop" data-of="plug" aria-hidden="true"></i><h1>Something in the studio broke</h1><p>Reload the page to continue.</p></div></main></div>';
} });
// At once: the first picture of the page has the logo in it, so that it can go on from where the page before had it.
if (location.pathname === "/videos/") { watchFocus(); flushSync(() => root.render(<Start />)); }
else {
  bindKeys();
  followPictures();
  followSongs();
  followSound();
  flushSync(() => root.render(<App />));
  boot();
}
if (import.meta.hot) import("./live");
