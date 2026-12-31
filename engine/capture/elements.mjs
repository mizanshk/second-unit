// Every element of a page that can be seen, so that the camera can be aimed at any of them.
//
//   writeElements(page, clip, folder, signedIn)   reads the open Playwright page and writes <folder>/elements.json:
//
//   { "page": [1440, 900], "elements": [{ "name", "full"?, "html", "component"?, "x", "y", "w", "h", "depth", "parent", "solid"?, "group"? }] }
//
// Boxes are in the page's own px from the corner of the clip, cut to what shows, like `at` and `focus` in shot.json.
// The list goes from the back to the front, so a later element lies over an earlier one. parent: the place in the list
// of the element around it, or -1. full: the whole name, where `name` is cut short. solid: it hides what is behind it. group: it shows nothing itself, only what is in it.
// html: what the code calls it, as in "button.submit". component: the React component it was written in, where the page tells.
// signedIn: names that say who someone is, or look like a key, stay out of the file.
import { writeFileSync } from "node:fs";

const PRIVATE = /\S@\S+\.\w|(?=\S*\d)(?=\S*[a-z])[\w+/=-]{24}/i;
export async function writeElements(page, clip, folder, signedIn = false) {
  const components = await (page.within ?? page).evaluate(writtenIn).catch(() => []);   // page.within: the page's own world, for one that is read from another
  const list = await page.evaluate(seenElements, { clip, components });
  if (signedIn) for (const e of list) { if (PRIVATE.test(e.name)) e.name = "Text"; if (PRIVATE.test(e.full)) delete e.full; if (PRIVATE.test(e.html)) e.html = /^[\w-]+/.exec(e.html)[0]; }
  writeFileSync(`${folder}/elements.json`, `{\n "page": [${clip.width}, ${clip.height}],\n "elements": [\n${list.map((e) => `  ${JSON.stringify(e)}`).join(",\n")}\n ]\n}\n`);
  return list.length;
}

// Runs inside the page, where its scripts can be seen: for each of its elements the React component that element was
// written in. Only a development build tells. One out of a library is no place to look, so the next one out is taken.
export function writtenIn() {
  const LIBRARY = /^(Anonymous|Fragment|Suspense|Slot(Clone)?|Slottable|Primitive\w*|Presence\w*|Portal\w*|Popper\w*|(Nav|Router)?Link(Component)?|Image(Element)?|Outlet|Motion\w*|Styled\w*|Emotion\w*|Dialog\w*Modal|AppDev\w*|HotReload\w*)$|(Provider|Context|Consumer|Boundary|Router|Routes?|Handler|Impl|Scope|Layer|Template|Root)$/;
  const from = (f) => f._debugSource?.fileName ?? String(f._debugStack?.stack ?? "").split("\n")[2] ?? "", names = new Map();   // the file it was written in, the line after the one that made it
  for (const e of document.querySelectorAll("*")) {
    let f = e[Object.keys(e).find((k) => /^__react(Fiber|InternalInstance)\$/.test(k))], name = f ? "" : names.get(e.parentElement) ?? "";
    const least = f && Object.hasOwn(f, "_debugOwner") ? 2 : 4;   // in a page that doesn't tell the maker, the names may be shortened to a few letters
    for (let n = 0; f && !name && n < 300; n++) {
      const foreign = /node_modules|\/deps\//.test(from(f));
      f = f._debugOwner ?? f.owner ?? f.return;   // whose code it stands in, else what it stands in
      const type = f?.type, called = [f?.name, type?.displayName, type?.name, type?.render?.name, type?.type?.name].find((v) => typeof v === "string" && v);
      if (!foreign && called?.length >= least && /^[A-Z]\w*[a-z]\w*$/.test(called) && !LIBRARY.test(called)) name = called.slice(0, 60);
    }
    names.set(e, name);
  }
  return [...names.values()];
}

// Runs inside the page. nodes: a list that takes the elements themselves, for whoever goes on with them there.
export function seenElements({ clip, components, nodes }) {
  const LEAST = 4, LONGEST = 28, FULL = 160;   // px; letters in a name, and in the whole of it
  const NOTHING = new Set(["script", "style", "noscript", "template", "link", "meta", "br", "wbr", "defs", "title", "desc"]), FIELDS = new Set(["input", "textarea", "select"]), SHOWN = new Set([...FIELDS, "img", "svg", "video", "canvas", "iframe", "object", "embed", "progress", "meter"]);
  const WORDS = { a: "Link", img: "Picture", picture: "Picture", svg: "Icon", i: "Icon", video: "Video", canvas: "Drawing", input: "Field", textarea: "Field", select: "Field", button: "Button", nav: "Navigation", ul: "List", ol: "List", li: "List item", p: "Text", table: "Table", hr: "Line", iframe: "Frame", progress: "Progress", meter: "Meter",
    link: "Link", dialog: "Dialog", menu: "Menu", tab: "Tab", checkbox: "Checkbox", switch: "Switch", slider: "Slider", progressbar: "Progress", separator: "Line" };   // tags, then roles
  const page = { x: clip.x, y: clip.y, r: clip.x + clip.width, b: clip.y + clip.height };
  const cut = (p, q) => ({ x: Math.max(p.x, q.x), y: Math.max(p.y, q.y), r: Math.min(p.r, q.r), b: Math.min(p.b, q.b) });
  const near = (p, q, by = 0.5) => ["x", "y", "r", "b"].every((k) => Math.abs(p[k] - q[k]) <= by), holds = (p, q) => p.x <= q.x + 0.5 && p.y <= q.y + 0.5 && p.r >= q.r - 0.5 && p.b >= q.b - 0.5;
  const alpha = (colour) => { const [, a] = /[,/]\s*([\d.]+%?)\s*\)$/.exec(/^rgb\(/.test(colour) && !colour.includes("/") ? "" : colour) ?? []; return colour === "transparent" ? 0 : a === undefined ? 1 : a.endsWith("%") ? parseFloat(a) / 100 : Number(a); };

  // What a box draws itself. A background in the colour of what is behind it does not show.
  const draws = (s, behind) => (alpha(s.backgroundColor) > 0 && s.backgroundColor !== behind) || s.backgroundImage !== "none" || s.backdropFilter !== "none"
    || ["Top", "Right", "Bottom", "Left"].some((side) => parseFloat(s[`border${side}Width`]) > 0 && alpha(s[`border${side}Color`]) > 0) || (s.boxShadow.match(/[a-z]+\([^)]*\)/g) ?? []).some((c) => alpha(c) > 0);
  const around = (e, behind) => ["::before", "::after"].some((part) => { const s = getComputedStyle(e, part); return !["none", "normal"].includes(s.content) && s.display !== "none" && (/^"[^"\s]/.test(s.content) || draws(s, behind)); });
  const writes = (e) => (e.ownerSVGElement ? e.localName !== "g" : [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()));   // or is a shape in a drawing

  // Whether nothing behind it can show through: a colour, a gradient or a picture all over it. A picture that lets the
  // pointer through is taken for a veil, and one from another site, which can't be looked into, for a photo.
  const veiled = (e) => { try { const c = new OffscreenCanvas(24, 24).getContext("2d"); c.drawImage(e, 0, 0, 24, 24); return c.getImageData(0, 0, 24, 24).data.some((v, i) => i % 4 === 3 && v < 250); } catch { return false; } };
  function hides(e, s) {
    const photo = s.pointerEvents !== "none", w = e.naturalWidth || e.videoWidth, h = e.naturalHeight || e.videoHeight, image = s.backgroundImage;
    if (s.maskImage !== "none" || s.mixBlendMode !== "normal") return false;
    if (w && photo && (/fill|cover/.test(s.objectFit) || Math.abs(e.clientWidth / e.clientHeight - w / h) < 0.01) && !veiled(e)) return true;
    if (s.backgroundClip.includes("text")) return false;
    return alpha(s.backgroundColor) > 0.99 || (image.includes("url(") ? photo && s.backgroundSize.includes("cover")
      : image !== "none" && (s.backgroundRepeat === "repeat" || !/\d/.test(s.backgroundSize)) && image.match(/[a-z]+\([^()]*\)/g).every((c) => alpha(c) > 0.99));
  }
  // What `clip-path: inset(…)` leaves of a box, as in a picture that is about to be uncovered.
  function clipped(box, path) {
    const [t, r = t, b = t, l = r] = /^inset\(([^()]*?)( round .*)?\)$/.exec(path)?.[1].split(" ") ?? [], by = (v, of) => parseFloat(v) * (v.endsWith("%") ? of / 100 : 1), w = box.r - box.x, h = box.b - box.y;
    return t ? { x: box.x + by(l, w), y: box.y + by(t, h), r: box.r - by(r, w), b: box.b - by(b, h) } : null;
  }

  // Its text, else its label, else what it is. What someone typed into a field is never read. `lost` are the words in it
  // that don't show.
  const tidy = (text) => (text ?? "").replace(/\s+/g, " ").trim(), short = (t, longest) => (t.length <= longest ? t : `${(t.slice(0, longest + 1).replace(/\s?\S*$/, "") || t.slice(0, longest)).replace(/[\s:;,.–-]+$/, "")}…`);
  const wordsOf = (e) => e.innerText ?? e.textContent, nameOf = (e, lost) => (FIELDS.has(e.localName) ? "" : tidy(lost.reduce((text, gone) => text.replace(gone, " "), wordsOf(e)))) || tidy(e.getAttribute("aria-label")) || tidy(e.getAttribute("alt")) || tidy(e.labels?.[0]?.innerText) || tidy(e.getAttribute("placeholder")) || tidy(e.getAttribute("title"));

  // What the code calls it: the tag with its id, its test id or the first class that says what it is. A class that only says
  // how it looks is left out, and so is the part of a name that a build tool has made up.
  const MAKERS = new Set("css sc svelte astro jsx jss emotion framer radix headlessui mui".split(" ")), known = (e, name) => tidy(e.getAttribute(name));
  const LOOKS = new RegExp(`^(${[
    "([mp][trblxyse]?|[wh]|z|size|min|max|gap|space|inset|bg|text|font|leading|tracking|from|via|to|opacity|rounded|border|shadow|ring|outline|divide|justify|items|self|place|basis|grow|shrink|cursor|pointer|overflow|overscroll|aspect|transition|duration|ease|delay|animate|scale|rotate|translate|skew|origin|fill|stroke|whitespace|backdrop|blur|brightness|contrast|saturate|drop|mix|will|touch|decoration|accent|caret|is|has|js|no|d|g|f[sw])-.+",
    "(flex|grid|inline|table|list|content|object|col|row|order|top|right|bottom|left|start|end|line|scroll|snap|select|align|float|clear|break|columns)(-(\\d.*|[xytblr]|px|auto|full|none|all|both|min|max|fit|start|end|center|between|around|evenly|stretch|baseline|top|bottom|left|right|middle|wrap|nowrap|row|col|cols|rows|span|flow|block|flex|grid|table|item|cell|reverse|dense|first|last|contain|cover|fill|down|clamp|fixed|disc|decimal|inside|outside|smooth|through|words|normal|xs|sm|md|lg|xl))+",
    "flex|grid|block|inline|hidden|contents|table|container|relative|absolute|fixed|sticky|static|isolate|truncate|italic|underline|uppercase|lowercase|capitalize|antialiased|visible|invisible|border|rounded|shadow|outline|ring|blur|filter|transition|transform|resize|grow|shrink|group|peer|prose|row|col|dark|light|active|open|closed|selected|disabled|current|loading|loaded|flow-root|sr-only|not-italic|not-sr-only"].join("|")})$`);
  const madeUp = (w) => /^\d{4,}$/.test(w) || (w.length > 4 && !(/[aeiouy]/i.test(w) && /^([a-z]{2,}|[A-Z][a-z]+|[A-Z]{2,})([A-Z][a-z]{2,}|[A-Z]{2,4})*\d{0,2}$/.test(w)));
  function real(name) {
    const words = name.split(/[-_]+/).filter(Boolean), kept = words.filter((w) => !madeUp(w) && !MAKERS.has(w) && !/^\d+$/.test(w));
    return !words.some((w) => madeUp(w) || MAKERS.has(w)) ? name : kept.length ? new RegExp(kept.join("[-_]+")).exec(name)?.[0] ?? kept.at(-1) : "";
  }
  function htmlOf(e) {
    const tag = e.localName, id = known(e, "id"), test = known(e, "data-testid"), good = (name) => /^[a-z][\w-]*$/i.test(name) && name.length <= 48;
    if (good(id) && real(id) === id && !/_r_|^(root|app|__next|__nuxt)$/.test(id)) return `${tag}#${id}`;
    if (good(test)) return `${tag}[data-testid=${test}]`;
    const says = known(e, "class").split(" ").filter((c) => !/[^\w-]|^-/.test(c)).map(real).find((c) => good(c) && /[a-z]{2}/i.test(c) && !LOOKS.test(c));
    return says ? `${tag}.${says}` : tag;
  }
  const tells = ({ html, component }) => /[.#[]/.test(html) + !!component;   // how much is known of it
  const everything = [...document.querySelectorAll("*")], maker = new Map(components.length === everything.length ? everything.map((e, i) => [e, components[i]]) : []);   // none if the page has changed in between

  // One node for each element with a box. `flow` and `held` are the parts of the page in which its content and what is
  // positioned in it can show. `layer` and `context` say where it is painted: numbers compared from the left.
  let count = 0;
  function read(e, on) {
    const tag = e.localName, s = getComputedStyle(e), clear = on.clear * Number(s.opacity);
    if (NOTHING.has(tag) || s.display === "none") return [];
    const n = count++, kids = () => (tag === "slot" ? e.assignedElements() : [...(e.shadowRoot ? e.shadowRoot.children : Reflect.get(Element.prototype, "children", e))]);   // in a form, form.children may be a field called so
    if (s.display === "contents") return kids().flatMap((k) => read(k, on));
    const turn = s.transform === "none" ? on.turn : (on.turn ?? new DOMMatrix()).multiply(new DOMMatrix(s.transform));
    if (clear < 0.05 || !e.checkVisibility() || (s.backfaceVisibility === "hidden" && turn?.m33 < 0)) return [{ inner: [], lost: [wordsOf(e)] }];   // see-through, folded away or with its back to us
    const placed = s.position !== "static", rect = e.getBoundingClientRect(), whole = { x: rect.left, y: rect.top, r: rect.right, b: rect.bottom };
    const room = s.position === "fixed" ? page : s.position === "absolute" ? on.held : on.flow, clip = clipped(whole, s.clipPath), box = cut(clip ?? whole, room);
    const front = Element.prototype.matches.call(e, ":modal, :popover-open"), z = s.zIndex !== "auto" && (placed || on.boxes) ? Number(s.zIndex) : null;
    const own = z !== null || front || clear < on.clear || s.transform !== "none" || s.filter !== "none" || s.isolation === "isolate" || ["fixed", "sticky"].includes(s.position);
    const layer = front ? [Infinity, n] : own || placed ? [...on.context, z ?? 0, n] : on.layer, order = layer === on.layer ? [...layer, -0.5, n] : layer;
    const show = s.visibility === "visible", solid = clear > 0.99 && show && hides(e, s);
    const flow = s.overflowX === "visible" && s.overflowY === "visible" && !clip ? room : box, held = placed || s.transform !== "none" ? flow : clip ? cut(clip, on.held) : on.held;
    const inside = { clear, flow, held, turn: s.transformStyle === "preserve-3d" ? turn : null, boxes: /flex|grid/.test(s.display), layer, context: own ? layer : on.context, behind: alpha(s.backgroundColor) > 0.99 && solid ? s.backgroundColor : on.behind };
    const inner = tag === "svg" && Math.min(rect.width, rect.height) < 64 ? [] : kids().flatMap((k) => read(k, inside));   // an icon is one thing, a chart is many
    return [{ e, box, order, solid, show, draws: show && (SHOWN.has(tag) || writes(e) || draws(s, on.behind) || around(e, on.behind)), inner, first: n, last: count }];
  }
  const root = getComputedStyle(document.documentElement).backgroundColor, body = getComputedStyle(document.body).backgroundColor;
  const top = [...document.body.children].flatMap((e) => read(e, { clear: 1, flow: page, held: page, boxes: false, layer: [], context: [], behind: alpha(body) ? body : alpha(root) ? root : "rgb(255, 255, 255)" }));

  const before = (a, b) => { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; };
  const every = (nodes) => nodes.flatMap((n) => [n, ...every(n.inner)]), solids = every(top).filter((n) => n.solid);
  const covered = (n) => solids.some((s) => holds(s.box, n.box) && (s.first < n.first || s.first >= n.last) && before(s.order, n.order) > 0);   // by something that is not in it
  const small = ({ box }) => !(box.r - box.x >= LEAST && box.b - box.y >= LEAST);
  // What is left: nothing too small, hidden or empty, one element where several have the same box, and not the page
  // itself. A group's box may be a border's width off. A thing without words that is alone in one with a label takes it.
  function kept(n) {
    if (!n.e) return [];
    let inner = n.inner.flatMap(kept);
    const under = n.draws && !small(n) && covered(n), draws = n.draws && !small(n) && !under;
    n.lost = under && !inner.length ? [wordsOf(n.e)] : n.inner.flatMap((k) => k.lost);
    if (small(n) || near(n.box, page) || (!draws && !inner.length)) return inner;
    const { box, e } = n, words = n.show ? nameOf(e, n.lost) : ""; let { order, solid } = n, named = !!words, name = words || WORDS[e.getAttribute("role")] || WORDS[e.localName] || (e.ownerSVGElement ? "Shape" : "Box"), shows = draws, html = htmlOf(e), component = maker.get(e);
    for (const twin of inner.filter((k) => near(k.box, box, k.draws && draws ? 0.5 : 2))) {
      inner = inner.flatMap((k) => (k === twin ? k.inner : [k]));
      if ((twin.solid || !shows) && before(twin.order, order) > 0) order = twin.order;   // it is where what shows of it is
      shows ||= twin.draws; solid ||= twin.solid;
      if (!named) ({ name, named } = twin);
      if (tells(twin) > tells({ html, component })) ({ html, component } = twin);
    }
    if (named && inner.length === 1 && !inner[0].named) Object.assign(inner[0], { name, named });
    return [{ e, box, order, solid, draws: shows, name, named, html, component, inner }];
  }
  const tree = top.flatMap(kept), list = every(tree).sort((a, b) => before(a.order, b.order)), round = (v) => Math.round(v * 100) / 100;
  const tell = (nodes, parent, depth) => { for (const n of nodes) { Object.assign(n, { parent, depth }); tell(n.inner, n, depth + 1); } };
  tell(tree, null, 0);
  nodes?.push(...list.map((n) => n.e));
  return list.map(({ box, name, html, component, depth, parent, solid, draws }) => ({ name: short(name, LONGEST), ...(name.length > LONGEST && { full: short(name, FULL) }), html, ...(component && { component }), x: round(box.x - page.x), y: round(box.y - page.y), w: round(box.r - box.x), h: round(box.b - box.y), depth, parent: list.indexOf(parent), ...(solid && { solid }), ...(!draws && { group: true }) }));
}
