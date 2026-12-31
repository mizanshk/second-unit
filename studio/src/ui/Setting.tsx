// One line of a menu or a window that sets something: its name, and the control at the end. A switch is the whole line.
// A line that only says something is quiet: small and grey, so it isn’t taken for a setting.
import type { ComponentProps, ReactNode } from "react";
import "./ui.css";

export const Setting = ({ label, quiet, children, ...rest }: ComponentProps<"div"> & { label: ReactNode; quiet?: boolean }) => <div className="setting" data-quiet={quiet} {...rest}><span>{label}</span>{children}</div>;

type Switch = Omit<ComponentProps<"button">, "onClick"> & { label: string; on: boolean; set: (on: boolean) => void };
export const SettingSwitch = ({ label, on, set, ...rest }: Switch) => <button type="button" className="setting" role="switch" aria-checked={on} onClick={() => set(!on)} {...rest}><span>{label}</span><i className="switch" /></button>;
