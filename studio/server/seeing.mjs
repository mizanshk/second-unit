// What a rehearsal asks of a page (rehearse.mjs, capture.mjs --rehearse): what is on it, which thing a step means by a name,
// what lies under the pointer, and what the page looks like in words, to tell whether a click changed anything.
import { seenElements } from "../../engine/capture/elements.mjs";
import { namedElements } from "./make.mjs";
import { EYES } from "./recorder.mjs";

const MOST = 50, NEAR = 6;   // things an agent is told of; things that nearly have the name it gave
export const SEES = `${EYES}; if (globalThis.secondUnit) (${seeing})({ seenElements: ${seenElements}, namedElements: ${namedElements}, MOST: ${MOST}, NEAR: ${NEAR} });`;

// Runs inside the page, in the world beside it. components: which React component each element was written in. What a thing
// is called: its words, else its label; `html` and `component`, as the code calls it.
function seeing({ seenElements, namedElements, MOST, NEAR }) {
  const { all, up, climb, pressed, targetOf, byPlace, deep, veil } = secondUnit;
  const tidy = (t) => (t ?? "").replace(/\s+/g, " ").trim(), low = (t) => tidy(t).toLowerCase(), boxOf = (e) => { const { x, y, width: w, height: h } = e.getBoundingClientRect(); return { x, y, w, h }; };
  const same = (a, b, by = 2) => ["x", "y", "w", "h"].every((k) => Math.abs(a[k] - b[k]) <= by), around = (a, b) => a !== b && !!climb(b, (x) => x === a);
  const see = (components) => { const nodes = []; return seenElements({ clip: { x: 0, y: 0, width: innerWidth, height: innerHeight }, components, nodes }).map((s, i) => ({ ...s, e: nodes[i], words: s.full ?? s.name })); };
  const leaf = (s, i, all) => !s.group && !all.some((o) => o.parent === i && s.words.includes(o.words));   // not what only repeats the words of what is in it
  const inmost = (list, much = () => 1) => list.filter((s) => !list.some((o) => around(s.e, o.e) && much(o) >= much(s)));   // of those that lie in each other
  const holds = (s, part) => { const words = low(s.words); for (let i = words.indexOf(part); i >= 0; i = words.indexOf(part, i + 1)) if (![words[i - 1], words[i + part.length]].some((c) => /[\p{L}\d]/u.test(c ?? ""))) return true; return false; };   // as whole words
  // What presses it: itself, or what can be pressed around it.
  const hand = (e) => getComputedStyle(e).cursor === "pointer", presser = (e) => climb(e, (x) => pressed(x) || (hand(x) && !(up(x) && hand(up(x))))), pressing = (e) => presser(e) ?? e;
  function tell(e, seen, called) {
    const box = boxOf(e), s = seen.find((s) => s.e === e) ?? seen.find((s) => same(s, box) && (around(s.e, e) || around(e, s.e)));
    return { ...veil([{ name: called ?? s?.words ?? (tidy(e.innerText).slice(0, 80) || e.localName) }])[0], html: s?.html ?? e.localName, ...(s?.component && { component: s.component }), box, target: targetOf(e), place: byPlace(e) };
  }
  // Where several lie in each other it is one thing: what can be pressed, else the innermost. A label is for its field.
  function apart(list) {
    const press = (e) => { const p = pressing(e); return p !== e && (low(p.innerText) === low(e.innerText) || same(boxOf(p), boxOf(e))) ? p : e; };
    const few = [...new Set(list.map(press))], named = few.filter((e) => !(e.localName === "label" && e.control && few.includes(e.control)));
    return named.filter((e) => !named.some((o) => (around(e, o) && presser(e) !== e) || (around(o, e) && presser(o) === o)));
  }
  const visible = (e) => { const b = boxOf(e); return b.w > 0 && b.h > 0 && e.checkVisibility({ visibilityProperty: true }); };
  const named = () => namedElements({ pressed: true, most: MOST }).map((n) => ({ ...n, e: document.querySelector(n.target) }));

  Object.assign(secondUnit, {
    things(components) { const seen = see(components); return named().map(({ e, name, size }) => ({ ...tell(e, seen, name), size })).filter((e) => e.name !== "Text"); },
    // The things that a name may mean: by their words, by what the code calls them, by a selector of the page's own, or by
    // some of their words.
    find(components, given) {
      const seen = see(components), by = (is) => seen.filter(is).map((s) => s.e), component = () => { const all = by((s) => s.component === given); return all.filter((e) => !all.some((o) => around(o, e))); };
      for (const list of [() => apart(by((s) => [s.name, s.words].some((t) => tidy(t) === tidy(given)))), () => apart(by((s) => [s.name, s.words].some((t) => low(t) === low(given)))), () => apart(by((s) => s.html === given)), component,
        () => named().filter((n) => n.name === given).map((n) => n.e), () => { try { return all(given).filter(visible); } catch { return []; } },
        () => (low(given).length < 3 ? [] : apart(inmost(seen.filter((s) => !s.group && holds(s, low(given)))).map((s) => s.e)))]) { const found = list(); if (found.length) return found.map((e) => tell(e, seen)); }
      return [];
    },
    // What may have been meant when nothing has that name.
    near(components, given) {
      const seen = see(components), want = low(given), some = want.split(/[^\p{L}\d]+/u).filter((w) => w.length > 2), shares = (s) => { const has = low(`${s.words} ${s.html} ${s.component ?? ""}`); return has.includes(want) * 9 + some.filter((w) => has.includes(w)).length; };
      return apart(inmost(seen.filter((s) => !s.group && shares(s)), shares).sort((a, b) => shares(b) - shares(a)).map((s) => s.e)).slice(0, NEAR).map((e) => tell(e, seen));
    },
    // The things with these boxes, which a selector has found.
    at(components, boxes) { const seen = see(components), every = all("*"); return apart(boxes.map((b) => every.findLast((e) => same(boxOf(e), b, 0.5))).filter(Boolean)).map((e) => tell(e, seen)); },
    // What a press at this point lands on.
    hit(components, { x, y }) { const e = deep(x, y); return tell(e ? pressing(e) : document.body, see(components)); },
    // The page in words, and all that says how its parts stand. What only draws or follows the hand is left out.
    state(components) {
      const words = veil(see(components).filter(leaf).map((s) => ({ name: s.name }))).map((s) => s.name), parts = all("*").map((e) => [e.localName, e.checked, e.open, e.scrollTop, ...[...e.attributes].filter((a) => /^(id|class|hidden|disabled|src|href|aria-|data-)/.test(a.name) && !/focus|hover|press/.test(a.name)).map((a) => a.value)].join()).join("\n");
      let sum = 0; for (let i = 0; i < parts.length; i++) sum = (sum * 31 + parts.charCodeAt(i)) | 0;
      return { url: location.href, words: [...new Set(words)], parts: `${parts.length} ${sum}` };
    },
  });
}
