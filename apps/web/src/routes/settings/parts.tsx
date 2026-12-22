import type { ReactNode } from "react";
import { Icon } from "../../ui/Icon";

export const card = "glass flex flex-col gap-3.5 p-[18px] lg:p-[22px]";

export const Head = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><h2 className="font-semibold">{title}</h2>{children}</div>
);
export const Failure = ({ children }: { children: string | null | undefined }) => (children ? <p role="alert" className="text-[13px] text-danger">{children}</p> : null);
export const Saved = ({ show, children = "Saved" }: { show: boolean; children?: string }) => (show ? <p role="status" className="flex items-center gap-1.5 text-[13px] text-success"><Icon name="check" size={16} />{children}</p> : null);

const TONES = { warn: "var(--color-warning)", ok: "var(--color-success)", bad: "var(--color-danger)" };
export const toned = (tone: keyof typeof TONES) => ({ background: `color-mix(in srgb, ${TONES[tone]} 13%, transparent)`, borderColor: `color-mix(in srgb, ${TONES[tone]} 45%, transparent)` });
export const panel = "flex flex-col gap-2.5 rounded-[18px] border p-4";
