// One tooltip for the page. Any element with data-tip gets it; data-keys adds the shortcut, data-tip-of a line above it that
// says what the words are about: those are a person's own, so they come sooner and may be long.
// The first waits; after that its neighbours open at once, until the pointer has been away for a moment.
import { useEffect, useLayoutEffect, useRef, useState } from "react";

const WAIT = 500, SOON = 80, WARM = 300, FADE = 80;
type Tip = { text: string; keys?: string; of?: string; box: DOMRect; instant: boolean; closing?: boolean };

export function Tooltip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let on: Element | null = null, timer = 0, fade = 0, open = false, closedAt = -Infinity, hand = false;   // hand: the mouse was used last, not a key
    const close = () => {
      clearTimeout(timer);
      if (!open) return;
      open = false; closedAt = performance.now();
      setTip((t) => t && { ...t, closing: true });
      fade = window.setTimeout(() => setTip(null), FADE);
    };
    const enter = (target: Element | null, now = false) => {
      if (target === on) return;   // after a click it stays closed until the pointer has left and come back
      const warm = now || open || performance.now() - closedAt < WARM;
      close();
      on = target;
      if (!target) return;
      const show = () => {
        const { tip: text, keys, tipOf: of } = (target as HTMLElement).dataset;
        if (!target.isConnected || !text) return;
        clearTimeout(fade);
        open = true;
        setTip({ text, keys, of, box: target.getBoundingClientRect(), instant: warm });
      };
      if (warm) show(); else timer = window.setTimeout(show, (target as HTMLElement).dataset.tipOf ? SOON : WAIT);
    };
    const move = (e: PointerEvent) => { hand = true; if (e.pointerType === "mouse" && !e.buttons) enter((e.target as Element).closest("[data-tip]")); };
    // Where the keyboard goes there is no wait. In a menu it goes along with the hand, and then the hand's wait counts.
    const focus = (e: FocusEvent) => { if (hand) return; const to = e.target as Element; if (to.matches(":focus-visible")) enter(to.matches("[data-tip]") ? to : to.querySelector(".label[data-tip]"), true); };   // a slider has it on its name
    const blur = () => { if (!hand) leave(); }, leave = () => { close(); on = null; };
    const press = () => { close(); hand = true; closedAt = -Infinity; }, key = () => { close(); hand = false; };   // what a press opens is no neighbour: its first tooltip waits again
    const list: [string, (e: any) => void][] = [["pointermove", move], ["pointerdown", press], ["keydown", key], ["scroll", close], ["focusin", focus], ["focusout", blur]];
    for (const [name, f] of list) document.addEventListener(name, f, true);
    document.documentElement.addEventListener("pointerleave", leave);
    return () => { close(); for (const [name, f] of list) document.removeEventListener(name, f, true); document.documentElement.removeEventListener("pointerleave", leave); };
  }, []);
  useLayoutEffect(() => {   // above its control, or below when there is no room; always inside the window
    if (!tip || !el.current) return;
    const { offsetWidth: w, offsetHeight: h, style } = el.current, { box } = tip, below = box.top - h - 8 < 8;
    style.left = `${Math.min(Math.max(box.left + box.width / 2 - w / 2, 8), innerWidth - w - 8)}px`;
    style.top = `${below ? box.bottom + 8 : box.top - h - 8}px`;
    style.transformOrigin = below ? "top" : "bottom";
  }, [tip]);
  if (!tip) return null;
  return <div ref={el} key={tip.text} className="tooltip" data-instant={tip.instant} data-closing={tip.closing} role="tooltip" data-long={!!tip.of || undefined}>{tip.of && <small>{tip.of}</small>}{tip.of ? <p>{tip.text}</p> : tip.text}{tip.keys && <Keycap>{tip.keys}</Keycap>}</div>;
}

export const Keycap = ({ children }: { children: string }) => <kbd aria-hidden="true" data-key={children}>{children}</kbd>;
