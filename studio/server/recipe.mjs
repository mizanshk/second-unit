// The recipe of a page someone brought to where they want it: the address of its last full load and what was done since,
// as "setup" steps for engine/capture/capture.mjs. A recipe goes wherever its film goes, so nothing secret may get in.

// ---------- the address ----------
// Names of values that let someone in. A name is read word by word: "accessToken", "access_token" and "x-access-token" alike.
const TELLING = new Set("code token tokens key apikey secret sig signature session sess sid jsessionid phpsessid auth authorization oauth password passwd pwd pw pass passcode pin otp jwt ticket nonce credential credentials assertion samlresponse samlrequest relaystate verifier challenge csrf xsrf hmac hash login email magic invite reset".split(" "));
// The same written as one word: "accesstoken", "userpass", "otpcode".
const GLUED = /passw|kennwort|wachtwoord|passphrase|passcode|pword|pwd|token|secret|credential|signature|jwt|csrf|xsrf|(user|login|my|new|old)pass$|sess(ion)?(id|key)|(auth|api|access|private|share|invite|reset)(key|code|hash|sig)|(verif\w*|security|login|mfa|2fa|sms|pin)code|otp(code|pass)?$/;
const words = (name) => name.replace(/([a-z\d])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z\d]+/).filter(Boolean);
const read = (v) => { try { return decodeURIComponent(v.replaceAll("+", " ")); } catch { return v; } };
const JWT = /\beyJ[\w-]{8,}\.[\w-]+/, MARKED = /\b(sk|pk|rk|ghp|gho|ghs|github_pat|glpat|xox[a-z]|AKIA|ASIA|ya29|shpat)[-_.A-Z\d]\w{8,}/;
// Long and without a meaning to anyone, as only a program would make it.
export const tokenish = (v) => JWT.test(v) || MARKED.test(v) || (/[\w\-+/=.~]{20,}/.exec(v)?.[0] ?? "").split(/[/.=]/).some((p) => p.length >= 20 && /\d/.test(p) && /[a-z]/i.test(p) && !/^[a-z]+([-_]([a-z\d]{1,15}|[a-z]{16,}))+$/.test(p));
const madeUp = (v) => v.split(/[^a-z\d]+/i).some((p) => p.length > 7 && p.match(/\d+|\D+/g).length > 3);   // shorter, for names that say nothing
const names = (v) => /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$|^[\da-f]{32}$/i.test(v);   // which page, not who may see it

// typed: the names of fields in which something was typed that is left out. A form may put it into the address.
function secretPair(pair, typed) {
  const [name, ...rest] = pair.split("="), value = read(rest.join("=")), said = words(read(name));
  if (!rest.length) return tokenish(read(name));
  if (typed.has(read(name)) || said.some((w) => TELLING.has(w)) || TELLING.has(said.join("")) || GLUED.test(said.join(""))) return true;
  return (tokenish(value) && !(said.at(-1) === "id" && names(value))) || (/^[hkst]$/.test(name) && madeUp(value));
}
const pairs = (text, typed) => text.split("&").filter((p, _, all) => p && !secretPair(p, typed) && !(/^state=/.test(p) && all.some((q) => /^(code|\w+_token)=/.test(q)))).map((p) => {   // an address within the address
  const [name, ...rest] = p.split("="), value = read(rest.join("="));
  if (!/^(https?:\/|\/)[^?#]*[?#]/.test(value)) return p;
  const less = value.startsWith("/") ? clean(`http://x${value}`, typed).slice(8) : clean(value, typed);
  return less === value ? p : `${name}=${encodeURIComponent(less)}`;
}).join("&");

// In a path, what lets someone in comes after a word that says so: /reset-password/…, /users/password/edit/…, /acceptInvite/….
// Without one, what looks the same is mostly the name of a page, as in the addresses of documents.
const LEADS = new Set("reset password passwort forgot recover recovery invite invites invitation invitations accept join share shared magic verify verification confirm confirmation activate activation token tokens unsubscribe auth callback session login signin email".split(" "));
function cut(path) {
  const parts = path.replace(/;[^/]*/g, "").split("/"), leads = (part) => words(read(part ?? "")).some((w) => LEADS.has(w));
  const stop = parts.findIndex((part, i) => {
    const p = read(part), next = leads(parts[i - 1]) && /^[\w-]{6,}$/.test(p) && /\d/.test(p) && !/^[a-z]+([-_][a-z]+)*[-_]\d{1,2}$/.test(p);   // but not "step-2"
    return JWT.test(p) || MARKED.test(p) || next || (parts.slice(0, i + 1).some(leads) && (tokenish(p) || names(p) || /^\d{6,}$/.test(p)));
  });
  return (stop < 0 ? parts : parts.slice(0, stop)).join("/");
}

// The address without what lets someone in. What is left may lead somewhere else; then the page can't be filmed again.
const FURTHEST = 8000;   // letters of an address
export function clean(address, typed = new Set()) {
  const url = new URL(address);
  if (!/^(https?|file):$/.test(url.protocol)) return address.split(/[?#]/)[0].slice(0, 200);
  const path = (url.protocol === "file:" ? url.pathname : cut(url.pathname)) || "/", query = pairs(url.search.slice(1), typed);
  // A fragment is a place in the page, a route with a query of its own, or a list of values.
  const [route, ...rest] = url.hash.slice(1).split("?"), more = pairs(rest.join("?"), typed);
  const place = route.includes("=") ? pairs(route, typed) : tokenish(read(route)) ? "" : cut(route), hash = place + (more && `?${more}`);
  const site = `${url.protocol}//${url.host}`, asked = path + (query && `?${query}`);
  return site + ([asked + (hash && `#${hash}`), asked, path].find((a) => a.length < FURTHEST) ?? "/");
}

// ---------- the steps ----------
const MOST = 200, LONGEST = 2000, TARGET = 800;   // steps; letters typed; letters of a target
export const KEY = /^((Control|Alt|Shift|Meta)\+)*(Enter|Escape|Tab|Space|Arrow(Up|Down|Left|Right)|Key[A-Z]|Digit\d|Slash|Period|Comma|Backslash|Bracket(Left|Right)|[a-z/?.,[\]])$/;
// A target as this studio writes it: role and name, a text or a CSS path, maybe inside a frame. Nothing else that
// Playwright could read as a selector gets through.
export function goodTarget(target) {
  if (typeof target !== "string" || target.length > TARGET || /[\0-\x1f]/.test(target)) return false;
  return target.replace(/"(\\.|[^"\\])*"/g, '""').split(" >> ").every((part) => /^(role=[a-z]+\[name=""\]|text=""|css=[^{}<@;`]+|nth=\d+|internal:control=enter-frame)$/.test(part)) && !target.endsWith("enter-frame");
}
const number = (v, least, most) => typeof v === "number" && v >= least && v <= most;
const point = (p, least, most) => (number(p?.x, least, most) && number(p?.y, least, most) ? { x: p.x, y: p.y } : null);
const LEFT = {
  "sign-in": "This page needs a sign-in. The studio didn’t keep what you typed and pressed there.",
  payment: "This page needs a sign-in, or payment details. The studio didn’t keep what you typed there.",
  private: "Something typed here looked like a key, a code or a secret. The studio didn’t keep it, so this may need a sign-in.",
  frame: "Something was done in a part of the page from another site, maybe a sign-in. The studio didn’t keep it.",
};

// One step as the page told it, with nothing in it but what is known and in its limits, or null.
function goodStep(s) {
  const target = goodTarget(s?.target) ? s.target : null, aim = point(s?.aim, 0, 1);
  switch (s?.do) {
    case "click": case "hover": return target && { do: s.do, target, ...(aim && { aim }) };
    case "type": return target && typeof s.text === "string" && s.text.length <= LONGEST && !/[\0-\x08\x0b-\x1f]/.test(s.text) ? { do: "type", target, text: s.text, ...(s.clear === true && { clear: true }) } : null;
    case "set": return target && typeof s.value === "string" && s.value.length <= 200 && !/[\0-\x1f]/.test(s.value) ? { do: "set", target, value: s.value } : null;
    case "press": return KEY.test(s.key) ? { do: "press", key: s.key } : null;
    case "scroll": { const to = point(s.to, -1e7, 1e7); return to && (target || s.target === undefined) ? { do: "scroll", ...(target && { target }), to } : null; }
    case "left-out": return Object.hasOwn(LEFT, s.why) ? { do: "left-out", why: s.why, note: LEFT[s.why] } : null;
    default: return null;
  }
}

// What was done on one tab since its last full load. before: its recipe up to then.
export function newRecipe(address, before) {
  let url = address, steps = [], begun = false;
  const typed = before?.typed ?? new Set();   // names of fields whose text is left out
  const last = () => steps.at(-1), lone = (s) => s?.do === "press" && s.key.length === 1;
  function leave(why) {
    // An account name goes before its password, often on the page before it, and is called something else in every language.
    const who = steps.findIndex((s, i) => s.who || (why === "sign-in" && s.do === "type" && i >= steps.length - 4));
    if (why !== "frame" && who >= 0) steps = steps.slice(0, who);
    if (last()?.why !== why) steps.push(goodStep({ do: "left-out", why }));
  }
  return {
    typed,
    // Until something is done, the page may still tidy up its own address. Typing counts from the first letter: many pages
    // write into the address what is typed in a search field.
    moved: (to) => { if (!steps.length && !begun) url = to; },
    add(said) {
      if (said?.begun) { begun = true; return; }
      if (Array.isArray(said?.typed)) { for (const name of said.typed) typed.add(String(name)); return; }
      const s = goodStep(said);
      if (!s) return;
      if (s.do === "left-out") return leave(s.why);
      if (steps.length >= MOST) { if (last().do !== "left-out") leave("private"); return; }
      if (s.do === "hover" && steps.slice(-3).every((x) => x.do === "hover") && steps.length > 2) steps.splice(-3, 1);
      if (s.do === "scroll") {   // one for each scroller, where it ended
        const from = steps.findLastIndex((x) => x.do !== "scroll" && x.do !== "hover") + 1, same = steps.findIndex((x, i) => i >= from && x.do === "scroll" && x.target === s.target);
        if (same >= 0) steps.splice(same, 1);
      }
      if (["type", "set"].includes(s.do)) {   // it presses the field itself, and one step says what is in it now
        if (last()?.do === "click" && last().target === s.target) steps.pop();
        if (last()?.do === s.do && last().target === s.target) { const { clear } = steps.pop(); if (clear) s.clear = true; else delete s.clear; }
      }
      // Digits pressed one after the other are a code, also with a rest or a correction in between.
      if (said.digit === true) {
        let from = steps.length, digits = 0;
        for (let i = from - 1; i >= Math.max(0, from - 3); i--) if (steps[i].digit || steps[i].why === "private") { digits += steps[i].digit ? 1 : 2; from = i; }
        if (digits > 1) { steps.splice(from); return leave("private"); }
      }
      // So may be letters typed where there is no field.
      if (lone(s) && lone(last())) { steps.pop(); return leave("private"); }
      if (last()?.why === "private" && lone(s)) return;
      steps.push({ ...s, ...(said.who === true && { who: true }), ...(said.digit === true && { digit: true }) });
    },
    read() {
      const at = clean(url, typed);
      return { url: at, setup: steps.map(({ who, digit, ...s }) => s), signIn: at !== url.replace(/[?#&]+$/, "") || steps.some((s) => s.do === "left-out") };
    },
  };
}
