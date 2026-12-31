// What runs in every page of the browser window: the "Film this" button, and a pen that writes down how the page was
// brought to where it is. Both live in a world of their own next to the page's: the page can't read or call them, and
// all it sees is an empty element where the button stands. Only what a person's hand does counts (isTrusted, and a hand on the field). What is typed into a secret
// field never leaves here.
//
// An agent brings a page to its state by steps it writes itself, so there it only looks (EYES): no button, no pen, but what
// it knows of the page's elements, and which fields are nobody's business.
export const WORLD = "second-unit", TELL = "secondUnitTell";
export const WATCH = `(${watch})()`, EYES = `(${watch})(true)`;

// Runs inside the page.
function watch(only) {
  if (globalThis.secondUnit) return;
  // A frame from another site keeps to itself: nothing in it is written down.
  try { for (let w = self; w !== w.parent; w = w.parent) if (!w.frameElement) return; } catch { return; }
  const isTop = self === top, tell = only ? () => {} : (what) => globalThis.secondUnitTell(JSON.stringify(what)), hand = isTop ? { place: null, at: null, rests: [] } : top.secondUnit.hand;   // where the hand last rested or pressed, and where it is now, in the page's px
  const on = only ? () => {} : (names, f, passive = false) => { for (const name of names.split(" ")) addEventListener(name, (e) => { if (e.isTrusted) f(e); }, { capture: true, passive }); };

  // ---------- the page's elements ----------
  // A form hands out its fields under their names, also where a page's element has something of its own: form.matches, form.id.
  const fits = (e, css) => Element.prototype.matches.call(e, css);
  const squash = (text) => (text ?? "").replace(/\s+/g, " ").trim();
  const up = (e) => e.parentElement ?? (e.getRootNode() instanceof ShadowRoot ? e.getRootNode().host : null);
  const climb = (e, is) => { for (; e; e = up(e)) if (is(e)) return e; return null; };
  let known = null;   // for a moment: the page and every part of it with a tree of its own, and what its fields are for
  const roots = (from) => [from, ...(from.shadowRoot ? roots(from.shadowRoot) : []), ...[...from.querySelectorAll("*")].filter((e) => e.shadowRoot).flatMap((e) => roots(e.shadowRoot))];
  const now = () => known ??= (setTimeout(() => { known = null; }, 100), { parts: roots(document), why: new Map(), loose: null }), parts = () => now().parts;
  const all = (css, from = document) => (from === document ? parts() : parts().length === 1 ? [from] : roots(from)).flatMap((r) => [...r.querySelectorAll(css)]);

  // ---------- secrets ----------
  const SECRET = /pass ?(word|code|phrase|key|wd)|\b(user|login|my|new|old)?pass(wd)?\b|\bpwd?\b|\bpword|kennwort|passwort|contrase|(?<!palabras? )\bclave\b|mot de passe|\bsenha\b|wachtwoord|hasło|losenord|adgangskode|passord|salasana|\bheslo\b|jelszo|parola(?! chiave)|\bsifre|парол|密码|密碼|パスワード|暗証|비밀번호|secret|token|bearer|(api|access|private|secret|licen[sc]e|recovery|encryption) ?key|(seed|recovery) ?phrase|mnemonic|\botp|[2m]fa\b|totp|authenticat|one ?time|two ?(factor|step)|\bpin\b|cod(e|es|igo)\b|kod(e|en|u)?\b|koodi|(^|[^а-яё])код([^а-яё]|$)|验证|驗證|校验|認証|確認コード|인증|verif|\bdigits?\b|(sent|texted|emailed) (to )?you|security (answer|question)|\bssn\b|social security|\btan\b/i;
  const PAYMENT = /\bcc ?(num|number|exp|csc|name|type)\b|\bcvv2?\b|\bcvc2?\b|\bcsc\b|card ?(n(o|um|umber|r)?\b|holder|exp|code)|(credit|debit|bank|gift) ?card|(name|number) on card|\biban\b|\bbic\b|swift ?code|account ?(n(o|um|umber|r)\b)|routing|sort ?code|\bexp(iry|iration|ires)?\b|\bmm ?\/ ?yy|kreditkarte|kartennummer|tarjeta|carte bancaire/i;
  const PLAIN = /(zip|post(al)?|country|area|promo|discount|coupon|voucher|colou?r|source|product|item|embed|qr|bar|error|status) ?(codes?|kod(e|en)?\b)|\b(codigo|code) (postal|promo\w*)|\b((en|de|uni|vs|geo|hex|short)|(language|currency) )codes?\b|\bcode ?(editor|mirror|block|snippet)/gi;
  const SIGNS = /\b(log|sign)[ _-]?(in|on|up)\b|password|authenticat|two[ -]factor|\bsso\b|register|create (an|your) account|anmelden|einloggen|connexion|iniciar|inloggen|logga in|logg inn|log ind|zaloguj|accedi|войти|登录|登錄|ログイン|로그인/i, WHO = /e ?mail|user ?(name|id)|\blogin\b|phone|mobile|\baccount\b|benutzer|nutzername|usuario|utilisateur|identifiant|gebruiker|anvandar|bruger|bruker|uzytkownik|логин|пользовател|用户名|帳號|账号|ユーザー|아이디/i;
  // One word with a digit in it, or digits in groups, may be a code. Only a field that is plainly for something else has it written down.
  const CODE = /^(?=.*\d)\S{4,}$|^\d[\d\s-]{2,}$/, HARMLESS = /\b(plain|search|find|filter|query|title|topic|subject|name|label|amount|price|cost|budget|total|quantity|qty|count|size|width|height|length|weight|year|age|date|day|month|time|hours?|minutes?|duration|address|street|city|zip|url|link|website|domain|version|model|percent|rate|salary|distance|page|comment|message|note|description|tasks?|todo|items?|product|project|tags?|suche|titel|betrag|preis|menge|anzahl|jahr|datum|buscar|titulo|precio|cantidad|fecha|recherche|titre|prix|montant|annee)\b/i;
  const JWT = /\beyJ[\w-]{8,}\.[\w-]+/, MARKED = /\b(sk|pk|rk|ghp|gho|ghs|github_pat|glpat|xox[a-z]|AKIA|ASIA|ya29|shpat)[-_.A-Z\d]\w{8,}/, MAIL = /[^\s@]+@[^\s@]+\.\w/;
  const UNTYPED = /^(button|submit|reset|image|checkbox|radio|file|hidden)$/, PICKED = /^(date|month|week|time|datetime-local|range|color)$/, FIELDS = "input, textarea, [contenteditable]:not([contenteditable=false])";
  const fieldOf = (e) => climb(e, (x) => (x.isContentEditable ? !up(x)?.isContentEditable : fits(x, "textarea, select") || (x.localName === "input" && !UNTYPED.test(x.type))));
  const valueOf = (f) => (f.isContentEditable ? f.innerText.replace(/\n$/, "") : f.value);

  // Everything that says what a field is for, as words. told: only what is there for the person or the form.
  function about(f, told = false) {
    const text = (x) => squash(f.isContentEditable ? x.textContent.replace(f.textContent, "") : x.textContent), near = [up(f), up(f) && up(up(f))].find((x) => x && x !== document.body && x.childElementCount < 6 && text(x)), alone = near && text(near).length < 80 && all(FIELDS, near).length < 2 ? text(near) : "";
    const said = [...(told ? [] : [f.id, f.getAttribute("class"), f.dataset.testid]), f.name, f.getAttribute("autocomplete"), f.getAttribute("placeholder"), f.title, f.getAttribute("aria-label"), ...(f.getAttribute("aria-labelledby") ?? "").split(/\s+/).map((id) => id && f.getRootNode().getElementById(id)?.textContent), ...[...(f.labels ?? [])].map((l) => l.textContent), alone];
    return said.filter((t) => typeof t === "string").join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/[_\-\s]+/g, " ").replace(PLAIN, " plain ");
  }
  // Once a password, always one: "show password" turns its field into a plain one, or puts another in its place.
  const passwords = new Map(), note = () => { for (const f of all("input[type=password]")) { if (!passwords.has(f)) unnamed(f); passwords.set(f, f.value); } };   // the fields, and what was last in them
  const again = (f) => { const text = valueOf(f); if (text.length > 2 && !passwords.has(f) && [...passwords.values()].includes(text)) { passwords.set(f, text); known = null; } };
  const secretOf = (f) => { const { why } = now(); if (!why.has(f)) why.set(f, asked(f)); return why.get(f); };
  function asked(f) {
    if (f.isContentEditable !== true && f.localName !== "input" && f.localName !== "textarea") return null;
    if (f.localName === "input" && UNTYPED.test(f.type)) return null;
    const auto = f.getAttribute("autocomplete") ?? "", said = about(f);
    if (/\bcc-/.test(auto) || PAYMENT.test(said)) return "payment";
    if (f.type === "password" || passwords.has(f) || /password|one-time-code/.test(auto) || SECRET.test(said) || f.matches(":autofill") || getComputedStyle(f).webkitTextSecurity !== "none") return "sign-in";
    // One field for each digit of a code, or a short one for all of them.
    if (f.maxLength === 1 || (f.maxLength > 2 && f.maxLength < 9 && (/numeric|decimal/.test(f.inputMode) || f.type === "tel") && !about(f, true).trim())) return "sign-in";
    const beside = f.localName === "input" && f.offsetWidth < 90 && climb(up(f), (x) => all(FIELDS, x).length > 3);
    return beside && all(FIELDS, beside).filter((x) => x.localName === "input" && Math.abs(x.offsetWidth - f.offsetWidth) < 2 && Math.abs(x.getBoundingClientRect().top - f.getBoundingClientRect().top) < 4).length > 3 ? "sign-in" : null;
  }
  // The form or the dialog around it. Without one: as much of the page around a secret field as is still one small group.
  const FORM = "form, dialog, [role=dialog], [role=alertdialog]", CONTROLS = "a[href], button, input, select, textarea, [role=button], [contenteditable]";
  const formsOf = (e) => { const found = []; for (let f = climb(e, (x) => fits(x, FORM)); f; f = climb(up(f), (x) => fits(x, FORM))) found.push(f); return found; };
  const groupOf = (f) => { let group = f; for (let e = up(f); e && e !== document.body && all(CONTROLS, e).length <= 10; e = up(e)) group = e; return group; };
  function signInOf(e) {
    const mine = e.nodeType === 1 && fieldOf(e), own = mine && secretOf(mine);
    if (own) return own;
    for (const form of formsOf(e)) for (const f of all(FIELDS, form)) { const why = secretOf(f); if (why) return why; }
    for (const [group, why] of now().loose ??= all(FIELDS).filter((f) => !formsOf(f).length && secretOf(f)).map((f) => [groupOf(f), secretOf(f)])) if (climb(e, (x) => x === group)) return why;
    if (!mine || !(/^(email|tel)$/.test(mine.type) || WHO.test(about(mine)))) return null;
    // The account's name is asked for first by many, on a form of its own.
    const [form] = formsOf(e), says = `${location.pathname} ${document.title} ${(form ?? document.body).innerText.slice(0, 600)}`;
    return SIGNS.test(says) || (form && all(FIELDS, form).filter((f) => !UNTYPED.test(f.type)).length === 1) ? "sign-in" : null;
  }
  const isCard = (t) => { const d = t.replace(/[\s-]/g, ""); return /^\d{13,19}$/.test(d) && [...d].reverse().reduce((sum, c, i) => sum + (i % 2 ? (c * 2 > 9 ? c * 2 - 9 : c * 2) : +c), 0) % 10 === 0; };
  const looksSecret = (t) => JWT.test(t) || MARKED.test(t) || isCard(t) || t.split(/\s/).some((w) => w.length >= 24 && /\d/.test(w) && /[a-z]/i.test(w) && /^[\w\-+/=]+$/.test(w));

  // ---------- targets ----------
  // How capture.mjs finds an element again: by role and name, else by its text, else by its place. Each fits one element only.
  const TAGS = { link: "a[href], area[href]", button: "button, input[type=button], input[type=submit], input[type=reset]", checkbox: "input[type=checkbox]", radio: "input[type=radio]", slider: "input[type=range]", spinbutton: "input[type=number]", combobox: "select:not([multiple], [size]), input[list]", searchbox: "input[type=search]:not([list])",
    textbox: "textarea, input:not([type], [list]), :is(input[type=text], input[type=email], input[type=tel], input[type=url]):not([list])", heading: "h1, h2, h3, h4, h5, h6", option: "option" };
  const GIVEN = new Set([...Object.keys(TAGS), "menuitem", "menuitemcheckbox", "menuitemradio", "tab", "switch", "treeitem"]), PRESSED = "a[href], button, input, select, textarea, summary, label, [role=button], [role=link], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=tab], [role=option], [role=checkbox], [role=radio], [role=switch], [role=treeitem], [contenteditable]:not([contenteditable=false])";
  const roleOf = (e) => { const given = e.getAttribute("role")?.trim().split(/\s+/)[0].toLowerCase(); return given ? (GIVEN.has(given) ? given : null) : Object.keys(TAGS).find((r) => e.matches(TAGS[r])) ?? null; };
  const shown = (e) => e.checkVisibility({ visibilityProperty: true }) && !climb(e, (x) => x.getAttribute("aria-hidden") === "true");
  function spoken(n, whole = true) {
    if (n.nodeType === 3) return n.data;
    if (n.nodeType !== 1 || /^(script|style|template|noscript)$/.test(n.localName)) return "";
    const s = getComputedStyle(n), part = (p) => /^"(.*)"$/.exec(getComputedStyle(n, p).content)?.[1].replace(/\\(.)/g, "$1") ?? "";
    if (!whole && (s.display === "none" || s.visibility !== "visible" || n.getAttribute("aria-hidden") === "true")) return "";
    let text = whole ? "" : squash(n.getAttribute("aria-label")) || (n.localName === "img" ? n.alt : n.localName === "svg" ? [...n.children].find((c) => c.localName === "title")?.textContent ?? "" : "");
    if (!text && !/^(img|svg|input|select|textarea)$/.test(n.localName)) text = part("::before") + [...(n.localName === "slot" ? n.assignedNodes() : [...n.childNodes].filter((c) => !c.assignedSlot)), ...(n.shadowRoot?.childNodes ?? [])].map((c) => spoken(c, false)).join("") + part("::after");
    return whole || (s.display === "inline" && n.localName !== "br") ? text : ` ${text} `;
  }
  function nameOf(e, role) {
    const by = (e.getAttribute("aria-labelledby") ?? "").split(/\s+/).map((id) => id && e.getRootNode().getElementById?.(id)).filter(Boolean).map((l) => spoken(l)).join(" ");
    const typed = /^(textbox|searchbox|spinbutton|slider|combobox)$/.test(role) || e.localName === "input" && /checkbox|radio/.test(e.type);
    return squash(squash(by) || squash(e.getAttribute("aria-label")) || (e.localName === "input" && role === "button" ? e.value : typed ? [...(e.labels ?? [])].map((l) => spoken(l)).join(" ") : spoken(e)) || e.title || (typed && e.getAttribute("placeholder")) || "");
  }
  const quoted = (t) => `"${t.replace(/["\\]/g, "\\$&")}"`, sayable = (t) => t.length > 0 && t.length <= 80 && !looksSecret(t) && !MAIL.test(t) && !/[\0-\x1f]/.test(t);
  function byRole(e) {
    const role = roleOf(e), name = role && shown(e) ? nameOf(e, role) : "";
    if (!sayable(name)) return null;
    const like = all(`[role="${role}" i]${TAGS[role] ? `, ${TAGS[role]}` : ""}`);
    return like.length < 1500 && like.every((x) => x === e || roleOf(x) !== role || nameOf(x, role) !== name || !shown(x)) ? `role=${role}[name=${quoted(name)}]` : null;
  }
  const own = (e) => { const runs = [""]; for (const n of e.childNodes) if (n.nodeType === 3) runs[runs.length - 1] += n.data; else if (n.nodeType === 1) runs.push(""); return runs.map(squash).filter(Boolean); };
  function byText(e) {
    const [text = ""] = own(e);
    return sayable(text) && !fieldOf(e) && all("*").every((x) => x === e || !x.firstChild || !own(x).includes(text)) ? `text=${JSON.stringify(text)}` : null;
  }
  const steady = (v) => v && v.length < 48 && !/\d{3}|[:«»]/.test(v) && !looksSecret(v);
  function byPlace(e) {
    const root = e.getRootNode(), one = (css) => { const found = root.querySelectorAll(css); return found.length === 1 && found[0] === e; };
    const steps = [];
    for (let x = e; x; x = x.parentElement) {
      const names = [steady(x.getAttribute("id")) && `#${CSS.escape(x.getAttribute("id"))}`, ...["data-testid", "name", "aria-label", "placeholder"].map((a) => steady(x.getAttribute(a)) && !/["\\]/.test(x.getAttribute(a)) && `${CSS.escape(x.localName)}[${a}="${x.getAttribute(a)}"]`)].filter(Boolean);
      const short = names.map((n) => [n, ...steps].join(" > ")).find(one);
      if (short) return css(short);
      let nth = 1; for (let e = x; (e = e.previousElementSibling);) if (e.localName !== "second-unit") nth++;   // the button may be in a dialog
      steps.unshift(x === document.documentElement || x === document.body ? x.localName : `${CSS.escape(x.localName)}:nth-child(${nth})`);
      if (x === document.body || x === document.documentElement) break;
    }
    return css(steps.join(" > "));
    function css(path) {
      if (!(root instanceof ShadowRoot)) return `css=${path}`;
      const found = all(path, root.host);
      return `${byPlace(root.host)} >> css=${path}${found.length > 1 ? ` >> nth=${found.indexOf(e)}` : ""}`;
    }
  }
  const into = (w) => (w === top ? "" : `${into(w.parent)}${w.parent.secondUnit.byPlace(w.frameElement)} >> internal:control=enter-frame >> `);
  const targetOf = (e) => into(self) + (byRole(e) ?? byText(e) ?? byPlace(e));
  // The thing a hand is on: what can be pressed around it, else itself. aim: where in its box.
  const pressable = (at) => climb(at, (n) => fits(n, PRESSED)) ?? at;
  function describe(at, x, y) {
    const e = pressable(at), r = e.getBoundingClientRect(), part = (v, from, size) => Math.min(1, Math.max(0, Math.round(((v - from) / (size || 1)) * 1000) / 1000));
    return { target: targetOf(e), aim: { x: part(x, r.left, r.width), y: part(y, r.top, r.height) } };
  }

  // One key of a keypad, on which a PIN is pressed: it says a digit, or it is one of ten or more alike in three columns.
  const KEY = /^((digit|number|key|press|button) )?(\d|zero|one|two|three|four|five|six|seven|eight|nine)$|^\d ?(\+|\p{L}{3,4})$/iu;
  function keyOf(at) {
    const e = pressable(at), r = e.getBoundingClientRect();
    if ([e.textContent, up(e)?.textContent, e.value, e.getAttribute("aria-label")].some((t) => typeof t === "string" && KEY.test(squash(t.slice(0, 40))))) return true;
    const pad = r.width < 160 && climb(up(e), (x) => all(PRESSED, x).length > 9), like = pad ? all(PRESSED, pad).map((x) => x.getBoundingClientRect()).filter((q) => Math.abs(q.width - r.width) < 2 && Math.abs(q.height - r.height) < 2) : [];
    return like.length > 9 && like.length < 16 && new Set(like.map((q) => Math.round(q.left))).size === 3;
  }

  // ---------- writing down ----------
  const step = (s) => { hand.rests = []; tell(s); }, left = (why) => step({ do: "left-out", why });
  const hovers = (rests) => { for (const { on: _, place: __, ...hover } of rests) tell(hover); };
  const unnamed = (f) => tell({ typed: [f.name, f.id].filter((n) => n && typeof n === "string") });   // a form that sends by address names its fields there

  // A field is read once, when the hand goes on to something else. By then the page may have taken it away.
  const typed = new Map(), picked = (f) => f.localName === "select" || PICKED.test(f.type);
  function commit() {
    for (const [f, { why, target, clear, who, plain }] of typed) {
      typed.delete(f);
      const text = f.localName === "select" ? f.selectedOptions[0]?.label ?? "" : valueOf(f), secret = why || (looksSecret(text) || (!plain && CODE.test(text.trim())) || text.length > 2000 ? "private" : null);
      if (secret) { unnamed(f); left(secret); }
      else step(picked(f) ? { do: "set", target, value: text } : { do: "type", target, text, ...(clear && { clear }), ...(who && { who }) });
    }
  }
  // Only a field that a hand is on: a page can write into its own as well, and the browser doesn't tell the two apart.
  let held = null;
  on("pointerdown keydown paste drop compositionstart", (e) => { held = fieldOf(pressed(e)); });
  function begins(f) {
    if (!f || typed.has(f) || !(f === held || picked(f))) return;
    tellScrolled(); commit(); again(f);
    const says = picked(f) ? "plain" : about(f, true).trim(), why = signInOf(f) ?? (says ? null : "private");   // a field that doesn't say what it is for could be for anything
    if (why) unnamed(f);
    tell({ begun: true });
    typed.set(f, { why, target: targetOf(f), clear: !!valueOf(f), who: WHO.test(about(f)) || /^(email|tel)$/.test(f.type), plain: f.type === "search" || HARMLESS.test(says) });
  }
  const at = (e) => e.composedPath()[0], pressed = (e) => (at(e).nodeType === 1 ? at(e) : document.body), BREAK = /^insert(LineBreak|Paragraph)$/;
  on("beforeinput", (e) => { const f = fieldOf(at(e)); if (f?.localName !== "input" || !BREAK.test(e.inputType)) begins(f); });   // Enter in a field of one line writes nothing
  on("input change", (e) => { const f = fieldOf(at(e)); if (!f || (e.type === "change" && !typed.has(f) && !picked(f))) return; begins(f); const t = typed.get(f); if (!t) return; t.why ||= signInOf(f); if (e.type === "change") commit(); });
  on("focusin", note); on("focusout", () => commit());

  // Keys that do something by themselves: Enter, Escape, arrows, shortcuts. Letters go into a field, or are a shortcut when there is none.
  const ALONE = /^(Enter|Escape|Tab|Arrow(Up|Down|Left|Right))$/, TEXT = /^Key[ACVXZ]$/, BROWSER = /^(Key[FGLNPQRTW]|Digit\d|Equal|Minus)$/;
  on("keydown", (e) => {
    handled = performance.now(); note();
    if (e.isComposing || ours(e)) return;
    const to = pressed(e), f = fieldOf(to), chord = e.metaKey || e.ctrlKey, start = `${e.ctrlKey ? "Control+" : ""}${e.altKey ? "Alt+" : ""}${e.shiftKey ? "Shift+" : ""}${e.metaKey ? "Meta+" : ""}`;
    let key = null;
    if (ALONE.test(e.key)) key = f && /Left|Right/.test(e.key) && !chord ? null : start + e.key;
    else if (e.key === " ") key = f ? null : "Space";
    else if (chord) key = TEXT.test(e.code) || (e.metaKey && BROWSER.test(e.code)) || !/^(Key[A-Z]|Slash|Period|Comma|Backslash|Bracket(Left|Right))$/.test(e.code) ? null : start + e.code;
    else if (!f && !e.altKey && /^[a-z/?.,[\]\d]$/i.test(e.key) && [document.body, null].includes(document.activeElement)) key = /\d/.test(e.key) ? "" : e.key.toLowerCase();
    if (key === null) return;
    tellScrolled(); commit();
    if (signInOf(to)) return left("sign-in");
    if (key === "") return left("private");
    // In a long text Enter is a new line, unless the page sends it off.
    if (e.key === "Enter" && !chord && f && f.localName !== "input" && f.localName !== "select") { const was = valueOf(f); newline = { f, was, send: () => step({ do: "press", key }) }; setTimeout(() => { newline?.send(); newline = null; }, 60); return; }
    step({ do: "press", key });
  });
  let handled = -Infinity, newline = null;
  on("beforeinput", (e) => { if (BREAK.test(e.inputType)) newline = null; });

  // Presses. What was pressed is read before the page hears of it, and counts once the button is up in the same place.
  let press = null, timer = 0, spot = null;
  const outside = (x, y) => { for (let w = self; w !== top; w = w.parent) { const r = w.frameElement.getBoundingClientRect(); x += r.left + w.frameElement.clientLeft; y += r.top + w.frameElement.clientTop; } return { x, y }; };
  const settle = () => { clearTimeout(timer); timer = setTimeout(() => {   // the hand rests: whatever shows only under it can be brought back
    const e = spot && deep(spot.x, spot.y);
    if (!e) return;
    const place = hand.place = outside(spot.x, spot.y);
    if (!signInOf(e)) hand.rests = [...hand.rests.filter((r) => r.on !== e).slice(-2), { do: "hover", ...describe(e, spot.x, spot.y), on: e, place }];   // a menu inside a menu takes a few
  }, 250); };
  const deep = (x, y) => { let e = document.elementFromPoint(x, y); while (e?.shadowRoot?.elementFromPoint(x, y) && e.shadowRoot.elementFromPoint(x, y) !== e) e = e.shadowRoot.elementFromPoint(x, y); return e; };
  on("pointerdown", (e) => {
    handled = performance.now(); note();
    if (button.takes(e)) return;
    tellScrolled();
    const { rests } = hand;
    commit(); clearTimeout(timer);
    if (e.button) return;
    const to = at(e), why = signInOf(to), { x, y } = spot = { x: e.clientX, y: e.clientY };
    press = { x, y, why, rests: rests.filter((r) => !r.on.contains(to) && !to.contains(r.on)), to, click: why ? null : { do: "click", ...describe(to, x, y), ...(keyOf(to) && { digit: true }) } };
    hand.place = hand.at = outside(x, y);
  });
  on("pointerup", (e) => {
    if (button.takes(e) || !press || e.button) return;
    const { x, y, why, rests, to, click } = press; press = null;
    if (Math.hypot(e.clientX - x, e.clientY - y) > 8) return;
    if (why) return left(why);
    const f = fieldOf(to);
    hovers(rests);
    if (f && picked(f)) hand.rests = []; else step(click);   // what is picked is told once it is
  });
  on("pointermove", (e) => {
    if (e.buttons) handled = performance.now();
    if (button.over(e)) { hand.at = null; return clearTimeout(timer); }
    hand.at = outside(e.clientX, e.clientY);
    if (spot && Math.hypot(e.clientX - spot.x, e.clientY - spot.y) < 3) return;
    spot = { x: e.clientX, y: e.clientY }; settle();
  }, true);
  document.addEventListener("mouseleave", (e) => { if (e.isTrusted) { clearTimeout(timer); if (isTop) hand.at = null; } });
  on("blur", (e) => { if (e.target === window) setTimeout(() => { const f = document.activeElement; if (f?.localName === "iframe" && !f.contentDocument) left("frame"); }); });

  // Scrolling by hand, also as it runs out. What the page moves by itself is not a step.
  const moved = new Map();
  let scrolling = 0;
  const tellScrolled = () => { clearTimeout(scrolling); for (const [e, to] of moved) step({ do: "scroll", ...(e === document.scrollingElement && isTop ? {} : { target: into(self) + byPlace(e) }), to: to() }); moved.clear(); };
  on("wheel touchmove", () => { handled = performance.now(); }, true);
  on("scroll", (e) => {
    if (performance.now() - handled > 1200) return;
    handled = Math.max(handled, performance.now() - 900);
    const box = e.target === document ? document.scrollingElement : e.target, round = (v) => Math.round(v * 100) / 100;
    if (!box || box.localName === "input") return;   // a field of one line scrolls as it is typed in
    moved.delete(box); moved.set(box, () => ({ x: round(box.scrollLeft), y: round(box.scrollTop) }));
    clearTimeout(scrolling); scrolling = setTimeout(() => { tellScrolled(); if (spot && hand.at) settle(); }, 250);
  }, true);
  const flush = () => { newline?.send(); newline = null; tellScrolled(); commit(); for (const f of all("iframe, frame")) try { f.contentWindow.secondUnit?.flush(); } catch { /* from another site */ } };

  // ---------- the button ----------
  const button = isTop && !only && /^(https?|file):$/.test(location.protocol) ? filmThis() : { takes: () => false, over: () => false };
  const ours = (e) => button.host && e.composedPath()[0] === button.host;
  function filmThis() {
    const host = document.createElement("second-unit"), root = host.attachShadow({ mode: "closed" }), sheet = new CSSStyleSheet(), b = document.createElement("button"), ring = document.createElement("i"), label = document.createElement("span");
    sheet.replaceSync(`
      button { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 16px; border-radius: 18px; background: rgb(18 18 18 / 0.88); -webkit-backdrop-filter: blur(20px) saturate(1.6); backdrop-filter: blur(20px) saturate(1.6);
        box-shadow: inset 0 0.5px 0 rgb(255 255 255 / 0.12), inset 0 0 0 0.5px rgb(255 255 255 / 0.08), 0 0 0 0.5px rgb(0 0 0 / 0.6), 0 8px 24px rgb(0 0 0 / 0.32); color: rgb(255 255 255 / 0.92); font: 500 13px/1 ui-sans-serif, system-ui, sans-serif; white-space: nowrap; -webkit-font-smoothing: antialiased; cursor: pointer; user-select: none; -webkit-user-select: none; transition: transform 160ms cubic-bezier(0.16, 1, 0.3, 1); }
      button[data-pressed] { transform: scale(0.97); }
      button:focus-visible { outline: 2px solid rgb(255 255 255 / 0.5); outline-offset: 2px; }
      button[aria-disabled=true] { cursor: default; }
      i { display: none; box-sizing: border-box; width: 12px; height: 12px; border: 1.5px solid rgb(255 255 255 / 0.24); border-top-color: rgb(255 255 255 / 0.92); border-radius: 50%; animation: turn 600ms linear infinite; }
      button[aria-disabled=true] i { display: block; }
      @keyframes turn { to { transform: rotate(1turn); } }
      @media (prefers-reduced-motion: reduce) { i { animation-duration: 2400ms; } button { transition: none; } }`);
    root.adoptedStyleSheets = [sheet]; b.type = "button"; label.textContent = "Film this"; b.append(ring, label); root.append(b);
    const worn = { all: "initial", position: "fixed", inset: "auto auto 20px 50%", transform: "translateX(-50%)", width: "max-content", height: "auto", margin: "0", padding: "0", border: "0", background: "none", overflow: "visible", "z-index": "2147483647", display: "block" };
    let dressed = "";
    function style(more) {
      for (const { name } of [...host.attributes]) if (name !== "style" && name !== "popover") host.removeAttribute(name);
      host.popover = "manual"; host.style.cssText = Object.entries(Object.assign(worn, more)).map(([k, v]) => `${k}: ${v} !important`).join("; ");
      dressed = host.getAttribute("style");
    }
    style();
    // A page that dresses it up could hide it, or lay it unseen over something of its own.
    new MutationObserver(() => { if (host.attributes.length !== 2 || host.popover !== "manual" || host.getAttribute("style") !== dressed) style(); }).observe(host, { attributes: true });

    let hidden = false, busy = false, layers = "", grab = null, mine = false, moved = 0, last = -Infinity, loaded = document.readyState === "complete" ? performance.now() : Infinity;
    const over = (e) => { if (hidden || !host.isConnected) return false; const r = b.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
    // It lies over everything, also over what the page puts on top later. A page may throw it out; then it comes back.
    function keep() {
      if (hidden || !document.body || (performance.now() - loaded < 300 || loaded === Infinity) && performance.now() < 4000) return;   // not while the page still builds itself on what the server sent
      const home = [...document.querySelectorAll("dialog:modal")].at(-1) ?? document.documentElement;   // nothing outside a dialog can be pressed while it is open
      if (host.parentNode !== home) home.append(host);
      const now = [...document.querySelectorAll(":modal, :popover-open")].filter((e) => e !== host).length + (document.fullscreenElement ? ":full" : "");
      try { if (host.matches(":popover-open") && now !== layers) host.hidePopover(); if (!host.matches(":popover-open")) host.showPopover(); } catch { /* it is there all the same, only not on top */ }
      layers = now;
    }
    addEventListener("load", () => { loaded = performance.now(); });
    setInterval(keep, 300);

    const press = () => { if (!busy) { work(true); tell({ press: true }); } };
    const work = (is) => { busy = is; b.setAttribute("aria-disabled", is); label.textContent = is ? "Taking its picture" : "Film this"; };
    // A press on it stays between it and the hand: the page would close its menus. The browser closes open layers by itself
    // unless the press belongs to them, so the button belongs to the one on top; and a dialog asks before it closes.
    function takes(e) {
      if (e.type === "pointerdown") mine = over(e);   // what was pressed in the page can be let go over the button
      if (!mine || (!grab && !over(e))) return false;
      e.stopImmediatePropagation(); e.preventDefault(); last = performance.now();
      if (e.type === "pointerdown") { grab = { x: e.clientX, from: moved }; if (!e.button) b.dataset.pressed = ""; }
      if (e.type === "pointerup") { delete b.dataset.pressed; const still = Math.abs(e.clientX - grab.x) < 4; grab = null; if (still && !e.button && over(e)) press(); }
      return true;
    }
    const swallow = (e) => { if (mine && (grab || over(e))) { e.stopImmediatePropagation(); e.preventDefault(); } };
    on("mousedown mouseup click dblclick auxclick contextmenu touchstart touchend", (e) => { if (e.type === "click" && e.detail === 0 && e.target === host) { e.stopImmediatePropagation(); press(); } else swallow(e); });
    on("pointercancel", () => { grab = null; delete b.dataset.pressed; });
    on("cancel", (e) => { if (performance.now() - last < 400) { e.stopImmediatePropagation(); e.preventDefault(); } });
    // Dragged aside when the page needs that place.
    on("pointermove", (e) => {
      if (over(e)) b.popoverTargetElement = [...document.querySelectorAll(":popover-open")].filter((x) => x !== host && x.popover !== "manual").at(-1) ?? null;
      if (grab) { moved = Math.max(-innerWidth / 2 + 80, Math.min(innerWidth / 2 - 80, grab.from + e.clientX - grab.x)); style({ transform: `translateX(calc(-50% + ${moved}px))` }); }
    });
    return { host, over, takes, work, hide: () => { hidden = true; style({ display: "none" }); }, show: () => { hidden = false; style({ display: "block" }); keep(); } };
  }

  // ---------- for the studio ----------
  // Names of elements that would spell out what was typed into a secret field, as the boxes of a code do, or who is signed in.
  function veil(list) {
    const typed = all(FIELDS).filter((f) => !UNTYPED.test(f.type) && valueOf(f) && signInOf(f)).map(valueOf).concat([...passwords.values()].filter((t) => t.length > 2));
    return list.map((e) => { const name = e.name.replace(/…$|(?<=\S) \d+$/, ""); return MAIL.test(name) || typed.some((t) => t.includes(name) || name.includes(t)) ? { ...e, name: "Text" } : e; });
  }
  let sheet = null;
  globalThis.secondUnit = {
    hand, flush, byPlace, targetOf, veil, all, up, climb, deep, pressed: (e) => fits(e, PRESSED),
    // Why an agent may not type this where the text cursor is, or null.
    unfit(text) {
      known = null; note();
      let e = document.activeElement;
      while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement;
      if (/^i?frame$/.test(e?.localName)) try { return e.contentWindow.secondUnit.unfit(text); } catch { return "secret"; }   // from another site: nobody can tell what it asks for
      const f = e && fieldOf(e);
      return !f ? "nowhere" : secretOf(f) || looksSecret(text) ? "secret" : null;
    },
    work: (is) => button.work?.(is), show: () => button.show?.(), hide: () => button.hide?.(),
    // Writes down the rest, and says where the hand last was, whether it has to go back there, and what it rested on before:
    // a menu that shows only under the hand opens on the way.
    pose() {
      const { place, at, rests } = hand;
      flush(); hovers(rests);
      return { place, way: rests.map((r) => r.place).filter((p) => p !== place), away: !at || !place || Math.hypot(at.x - place.x, at.y - place.y) > 3 };
    },
    quiet(is) {   // the text cursor would blink into the picture
      sheet ??= Object.assign(new CSSStyleSheet()); sheet.replaceSync("*, *::before, *::after { caret-color: transparent !important; scroll-behavior: auto !important; }");
      document.adoptedStyleSheets = is ? [...document.adoptedStyleSheets, sheet] : document.adoptedStyleSheets.filter((s) => s !== sheet);
    },
  };
  if (isTop && !only) { const here = () => { if (document.visibilityState === "visible") tell({ here: true }); }; here(); document.addEventListener("visibilitychange", here); }
}
