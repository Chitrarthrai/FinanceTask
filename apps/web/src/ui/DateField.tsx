import { isDueDate, type LocalDate } from "@financetask/core";
import { useState } from "react";

/**
 * A date or time to type. While a part of it is missing, or the year is only half typed, the field reads as empty or as
 * the year 202: that never reaches the form. `onWrong` tells the form, so it doesn't save something else instead.
 */
export function DateField({ type = "date", label, hideLabel, value, min, disabled, tried, className = "", onChange, onWrong }: {
  type?: "date" | "time"; label: string; hideLabel?: boolean; value: string; min?: LocalDate; disabled?: boolean; /** Say what is wrong now, not only once the field is left. */ tried?: boolean; className?: string; onChange: (v: string) => void; onWrong: (wrong: boolean) => void;
}) {
  const [raw, setRaw] = useState(value);
  const [was, setWas] = useState(value);
  const [wrong, setWrong] = useState<string | null>(null);
  const [left, setLeft] = useState(false);
  if (was !== value) { setWas(value); setRaw(value); setWrong(null); }
  const read = (el: HTMLInputElement) => {
    const v = el.value;
    const w = !v && el.validity.badInput ? `Finish the ${type}, or clear it.` : type === "date" && v && !isDueDate(v) ? "Check the year." : null;
    setRaw(v); setWrong(w); onWrong(w !== null);
    if (!w && v !== value) onChange(v);
  };
  const input = <input type={type} className={`field ${className}`} aria-label={hideLabel ? label : undefined} aria-invalid={Boolean(wrong && (left || tried))} disabled={disabled} min={min} max={type === "date" ? "2100-12-31" : undefined} value={raw} onChange={(e) => read(e.currentTarget)} onFocus={() => setLeft(false)} onBlur={() => setLeft(true)} />;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {hideLabel ? input : <label className="label">{label}{input}</label>}
      {wrong && (left || tried) && <span role="alert" className="text-caption text-danger">{wrong}</span>}
    </div>
  );
}
