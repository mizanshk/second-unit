// Every button that says something in words or with an icon. Its kind says what it looks like, never the place it stands in.
// filled: the one thing to do here, once in a bar or a window. grey: everything else that has words. plain: without a fill until
// the pointer is on it, for what is used all the time; bright: as white as what it stands beside, like Save. icon: an icon alone, with its name in the tooltip.
import type { ComponentProps } from "react";
import "./ui.css";

type Props = ComponentProps<"button"> & { kind: "filled" | "grey" | "plain" | "icon"; size?: "large" | "round" | "title"; bright?: boolean; on?: boolean; lit?: boolean };   // on: what it opens is open, or what it does is going on. lit: it turns something on and off, and only its icon says which
export const Button = ({ kind, size, bright, on, lit, className = "", ...rest }: Props) => (
  <button type="button" {...rest} className={`button ${kind} ${className}`.trim()} data-size={size} data-bright={bright || undefined} data-on={on || undefined} data-lit={lit} />
);
