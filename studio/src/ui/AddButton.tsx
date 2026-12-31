// The "+" that adds one more of what it stands beside. It looks the same everywhere: where it stands only says how large it is.
import type { ComponentProps } from "react";
import { PlusIcon } from "../icons";
import "./ui.css";

type Props = Omit<ComponentProps<"button">, "aria-label" | "children"> & { label: string; tip: string };
export const AddButton = ({ label, tip, className = "", ...rest }: Props) => (
  <button {...rest} className={`add ${className}`.trim()} aria-label={label} data-tip={rest["aria-expanded"] ? undefined : tip}><PlusIcon /></button>
);
