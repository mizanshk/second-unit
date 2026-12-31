// One line of a list of things that were made: a small picture, a name with a second line under it, and at the end what else
// can be done with it. The line itself is a button, or a link. Where the name is a field, it is neither.
import { useState, type ComponentProps, type ReactNode } from "react";
import { uncrop } from "../format";
import { CheckIcon, PlayIcon } from "../icons";
import { useCut } from "../useCut";
import "./ui.css";

// A small picture with an edge, or, where there is none, an icon on a grey tile: the one that is given, else that of a video. large: as wide as there is room.
export function Still({ src, large, children }: { src?: string | null; large?: boolean; children?: ReactNode }) {
  const [lost, setLost] = useState<string | null>(null);   // the picture that couldn't be had
  return <span className="still" data-large={large || undefined}>{src && src !== lost ? <img src={src} alt="" draggable={false} onLoad={uncrop} onError={() => setLost(src)} /> : children ?? <PlayIcon />}</span>;
}

type Props = Omit<ComponentProps<"a">, "name"> & { name: ReactNode; says: ReactNode; picture?: ReactNode; on?: boolean };   // on: whether it is the open one, in a list that has one. children: the buttons at the end
export function Item({ name, says, picture, on, children, ...line }: Props) {
  const named = typeof name === "string", Line = (line.href ? "a" : named ? "button" : "div") as "a";
  return (
    <li className="item" data-on={on}>
      <Line className="item-main" aria-current={on ? (line.href ? "page" : true) : undefined} {...line}>{picture}<span>{named ? <Name>{name}</Name> : name}{says && <small>{says}</small>}</span></Line>
      {children}
      {on !== undefined && <span className="item-check">{on && <CheckIcon />}</span>}
    </li>
  );
}
function Name({ children }: { children: string }) {
  const [text, cut] = useCut(children);
  return <span ref={text} className="item-name" dir="auto" data-tip={cut ? children : undefined}>{children}</span>;
}
