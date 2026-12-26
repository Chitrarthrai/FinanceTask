import { monthTitle, shiftMonth } from "@financetask/core";
import type { CSSProperties } from "react";
import { useWide } from "../lib/useWide";
import { Icon } from "./Icon";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
/** The month in the address, or this one. There is nothing to see in a month that hasn't started. */
export const monthIn = (asked: string | null, thisMonth: string) => (asked && MONTH.test(asked) && asked < thisMonth ? asked : thisMonth);

/** Month by month, up to this one. */
export function MonthNav({ month, thisMonth, onGo }: { month: string; thisMonth: string; onGo: (m: string) => void }) {
  const wide = useWide();
  const past = month < thisMonth;
  return (
    <nav aria-label="Month" className="glass flex h-[52px] items-center gap-1 self-start p-1 max-lg:w-full max-lg:justify-between" style={{ borderRadius: 999 }}>
      <button type="button" className="round" aria-label={`Previous month, ${monthTitle(shiftMonth(month, -1))}`} onClick={() => onGo(shiftMonth(month, -1))}><Icon name="back" /></button>
      <span className="flex items-center justify-center gap-2 px-1 lg:min-w-[190px]" aria-live="polite">
        <b className="font-display text-[16px] font-semibold">{monthTitle(month)}</b>
        {past ? <span className="tag border border-(--past)" style={{ "--tone": "var(--past)" } as CSSProperties}>Past</span> : <span className="tag" style={{ "--tone": "var(--color-success)" } as CSSProperties}>● Now</span>}
      </span>
      {past ? <button type="button" className="round" aria-label={`Next month, ${monthTitle(shiftMonth(month, 1))}`} onClick={() => onGo(shiftMonth(month, 1))}><Icon name="next" /></button> : wide ? <span className="pl-1.5 pr-3.5 text-caption text-text2">Latest month</span> : <span className="w-11" />}
    </nav>
  );
}
