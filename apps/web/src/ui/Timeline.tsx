import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useWide } from "../lib/useWide";
import { daysUnderBudget, formatMoneyShort, monthName, shortDate, type CurrencyCode, type LocalDate, type TimelineDay } from "@financetask/core";

/** The month as bars with the allowance line. A slider: drag, or use the arrow keys, to look back. */
export function Timeline({ days, today, selected, onSelect, currency, size, children }: {
  days: TimelineDay[];
  today: LocalDate;
  selected: LocalDate;
  onSelect: (day: LocalDate) => void;
  currency: CurrencyCode;
  /** A chart that keeps one size whichever day is picked, and always says what that day was. */
  size?: [number, number];
  /** Shown under the chart on a past day, in place of the one-line summary. */
  children?: ReactNode;
}) {
  const wide = useWide();
  const past = selected !== today;
  const [W, H] = size ?? (!past ? [620, 112] : wide ? [760, 160] : [326, 112]);
  const BASE = H;
  // Picking a past day resizes the chart. A drag keeps the box it started with, so the day under the pointer doesn't jump.
  const box = useRef<DOMRect>(null);
  const step = W / days.length;
  const top = Math.max(1, ...days.map((d) => Math.max(d.spent ?? 0, d.allowance)));
  const y = (v: number) => BASE - (v / top) * (BASE - 12);
  const mid = (i: number) => (i + 0.5) * step;
  const last = days.findIndex((d) => d.date === today);
  const at = days.findIndex((d) => d.date === selected);
  const day = days[at];
  const closed = daysUnderBudget(days.filter((d) => d.date < today));
  const money = (v: number) => formatMoneyShort(v, currency);
  const pick = (i: number) => onSelect(days[Math.min(last, Math.max(0, i))].date);

  const onPointer = (e: PointerEvent<SVGSVGElement>) => {
    if (e.type === "pointermove" && e.buttons === 0) return;
    if (e.type === "pointerdown") e.currentTarget.setPointerCapture?.(e.pointerId);
    if (e.type === "pointerdown" || !box.current) box.current = e.currentTarget.getBoundingClientRect();
    pick(Math.floor(((e.clientX - box.current.left) / box.current.width) * days.length));
  };
  const onKey = (e: KeyboardEvent) => {
    const to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    pick(to);
  };

  return (
    <section className="glass flex min-w-0 flex-col gap-2.5 p-5" aria-labelledby="timeline-title">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 id="timeline-title" className="font-semibold">{monthName(today.slice(0, 7))}{(wide || !past || size) && " timeline"}</h2>
        <span className="text-caption text-text2">{!wide && (size || !past) ? "Drag to look back" : !past || size ? "Drag to scrub · arrow keys move a day" : `${shortDate(selected)} selected${wide ? " · ← → move · T today" : ""}`}</span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`} className="block w-full cursor-ew-resize touch-pan-y overflow-visible rounded-md"
        role="slider" tabIndex={0} aria-labelledby="timeline-title" aria-valuemin={1} aria-valuemax={last + 1} aria-valuenow={at + 1}
        aria-valuetext={`${shortDate(day.date)}: spent ${money(day.spent ?? 0)}, ${day.noBudget ? "no budget yet" : `allowance ${money(day.allowance)}`}`}
        onPointerDown={onPointer} onPointerMove={onPointer} onKeyDown={onKey}
      >
        {days.map((d, i) => {
          const h = d.spent === null ? 6 : Math.max(4, BASE - y(d.spent));
          const over = !d.noBudget && d.spent !== null && d.spent > d.allowance;
          const color = i === at ? "var(--color-primary)" : d.spent === null ? "var(--track)" : over ? "var(--color-warning)" : "color-mix(in srgb, var(--color-primary) 55%, transparent)";
          return (
            <g key={d.date}>
              {d.date < today && !over && !d.noBudget && d.allowance > 0 && <circle className="bar-halo" cx={mid(i)} cy={BASE - h} r="7" fill="var(--color-success)" opacity=".35" />}
              <rect className="bar" style={{ animationDelay: `${i * 12}ms` }} x={i * step + step * 0.18} y={BASE - h} width={step * 0.64} height={h} rx="3" fill={color} />
            </g>
          );
        })}
        <polyline points={days.flatMap((d, i) => (d.noBudget ? [] : `${mid(i)},${y(d.allowance)}`)).join(" ")} fill="none" stroke="var(--color-text2)" strokeWidth="1.6" strokeDasharray="4 4" />
        <line x1={mid(at)} x2={mid(at)} y1="0" y2={BASE} stroke="var(--color-primary)" strokeWidth="2" />
        <circle cx={mid(at)} cy="6" r="6" fill="var(--color-primary)" stroke="var(--color-bg)" strokeWidth="2" />
      </svg>
      <div className="relative h-4 text-[11px] text-muted" aria-hidden="true">
        {days.map((d, i) => (i % 5 === 0 && i < days.length - 2) || i === days.length - 1 ? (
          <span key={d.date} className="num absolute -translate-x-1/2" style={{ left: `${((i + 0.5) / days.length) * 100}%` }}>{i + 1}</span>
        ) : null)}
      </div>
      {past && !size ? children : <div className="flex flex-wrap justify-between gap-x-4 text-caption text-text2">
        <span><b className="text-text">{shortDate(day.date)}</b> · spent <span className="amt">{money(day.spent ?? 0)}</span>{!size && ` · ${closed} ${closed === 1 ? "day" : "days"} closed under budget`}</span>
        <span>{day.noBudget ? "no budget yet" : <>allowance <b className="num amt text-text">{money(day.allowance)}</b></>}</span>
      </div>}
    </section>
  );
}
