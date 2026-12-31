// Where more than a line is written. What it asks for stands in it until something does.
import type { ComponentProps } from "react";
import "./ui.css";

export const TextBox = ({ asks, ...rest }: ComponentProps<"textarea"> & { asks: string }) => <textarea className="text-box" aria-label={asks} placeholder={asks} {...rest} />;
