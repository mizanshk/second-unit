// Whether a text is cut short on screen, so that all of it can stand in the tooltip.
import { useEffect, useRef, useState } from "react";

export function useCut(text: string) {
  const el = useRef<HTMLElement>(null), [cut, setCut] = useState(false);
  useEffect(() => {
    const on = el.current!, all = document.createRange(), size = new ResizeObserver(() => setCut(all.getBoundingClientRect().right > on.getBoundingClientRect().right - parseFloat(getComputedStyle(on).paddingRight) + 0.05));   // to a part of a pixel, as the browser cuts it. It may tell once more when the text is gone
    all.selectNodeContents(on);
    size.observe(on);   // tells the size once at the start as well
    return () => size.disconnect();
  }, [text]);
  return [el, cut] as const;
}
