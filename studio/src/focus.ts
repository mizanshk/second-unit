// Where the keyboard is. The mouse never leaves it behind on a control, so after a click Space plays and Delete means
// the key under the playhead. A control that Tab has reached keeps its own keys.
let last = "", reached: Element | null = null, space = false;

export const TEXT = "input:not([type=radio]), textarea";
export const byTab = (el: Element | null) => !!el && el === reached;
// Something has closed. If Tab was on what opened it, or in what is gone with it, the keyboard goes back to what opened it.
export function giveBack(to: HTMLElement) {
  if (to !== reached && (!reached || reached.isConnected)) return false;
  reached = to; to.focus({ preventScroll: true });
  return true;
}

export const spaceDown = () => space;
// The key as the shortcuts name it, also with Caps Lock on. In another script, like Cyrillic, it goes by what a US keyboard has there.
type Key = { key: string; code: string };
export function keyOf({ key, code }: Key) {
  if (/^\p{L}$/u.test(key) && !/\p{Script=Latin}/u.test(key)) key = { BracketLeft: "[", BracketRight: "]" }[code] ?? (code.startsWith("Key") ? code[3] : key);
  return key.toLowerCase();
}
export const isSave = (e: Key & { metaKey: boolean; ctrlKey: boolean }) => (e.metaKey || e.ctrlKey) && keyOf(e) === "s";   // the one key that works everywhere, as the browser would save the page instead

export function watchFocus() {
  window.addEventListener("keydown", (e) => { last = e.key; space ||= e.key === " "; document.documentElement.toggleAttribute("data-keyed", true); }, true);
  window.addEventListener("keyup", (e) => { if (e.key === " ") space = false; }, true);
  window.addEventListener("blur", () => { space = false; });
  window.addEventListener("focusin", (e) => {
    const to = e.target as Element, radio = "input[type=radio]";
    if (last === "Tab" || (to.matches(radio) && reached?.matches(radio))) reached = to;   // arrows walk a group of radios
  }, true);
  window.addEventListener("pointerdown", (e) => {
    last = ""; reached = null; document.documentElement.toggleAttribute("data-keyed", false);
    const on = document.activeElement as HTMLElement | null, to = e.target as Element, sheet = on?.closest(".sheet");
    if (!on || on === document.body || on.contains(to)) return;
    // First of all, so a value being typed lands where it was typed and not where this press goes.
    if (on.matches(TEXT) || !sheet?.contains(to)) on.blur();
    on.closest<HTMLElement>(".modal")?.focus({ preventScroll: true });   // a window keeps the keyboard, or Escape would not reach it
  }, true);
  window.addEventListener("mousedown", (e) => {
    const to = e.target as Element;
    if (!to.closest(TEXT) && to.closest("button, label, [role=slider]")) e.preventDefault();
  }, true);
}
