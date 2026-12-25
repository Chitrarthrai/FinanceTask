import type { Category } from "@financetask/api";
import type { ReactNode } from "react";
import { categoryColor } from "../lib/format";
import { Icon } from "./Icon";

/** A chip that shows its own words, with the real control lying invisibly on top: native keyboard, picker and screen reader. */
export function PickSelect({ label, text, icon, value, onChange, on, plain, className = "", children }: {
  label: string; text: ReactNode; icon?: ReactNode; value: string; onChange: (v: string) => void; on?: boolean; plain?: boolean; className?: string; children: ReactNode;
}) {
  return (
    <span className={`cp ${className}`} data-on={on}>
      {icon}<span className="truncate">{text}</span>{!plain && <Icon name="down" size={14} />}
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>{children}</select>
    </span>
  );
}

export function PickTime({ type, label, text, value, max, onChange, className = "" }: { type: "date" | "time"; label: string; text: string; value: string; max?: string; onChange: (v: string) => void; className?: string }) {
  return (
    <span className={`cp ${className}`}>
      {text}
      {/* An empty value is a half-typed date, so the last full one is kept. */}
      <input type={type} aria-label={label} value={value} max={max} onChange={(e) => e.target.value && onChange(e.target.value)} onClick={(e) => e.currentTarget.showPicker?.()} />
    </span>
  );
}

export function TypeSwitch({ name, value, onChange, className = "" }: { name: string; value: "expense" | "income"; onChange: (t: "expense" | "income") => void; className?: string }) {
  return (
    <fieldset className={`seg glass ${className}`} style={{ borderRadius: 999 }}>
      <legend className="sr-only">Type</legend>
      {(["expense", "income"] as const).map((t) => (
        <label key={t}>
          <input type="radio" name={name} className="sr-only" checked={value === t} onChange={() => onChange(t)} />
          {t === "expense" ? "Expense" : "Income"}
        </label>
      ))}
    </fieldset>
  );
}

/** Category chips: the colour, a tick and the name, never colour alone. */
export function CategoryChips({ name, options, value, onChange, note, className = "flex-wrap" }: {
  name: string; options: Category[]; value: string | null; onChange: (id: string | null) => void; note?: (c: Category) => string | null; className?: string;
}) {
  return (
    <div className={`flex gap-2 ${className}`}>
      {options.map((c) => {
        const extra = note?.(c);
        return (
          <label key={c.id} className="cp flex-none" data-on={value === c.id}>
            {/* Clicking the chosen one again clears it. While it is only a guess, the caller takes that click as a yes. */}
            <input type="radio" name={name} aria-label={c.name} checked={value === c.id} onChange={() => onChange(c.id)} onClick={() => value === c.id && onChange(null)} />
            <span className="bead size-3.5" style={{ "--c": categoryColor(c.color) } as React.CSSProperties} aria-hidden="true" />
            {value === c.id && <Icon name="check" size={14} />}
            {c.name}
            {extra && <span className="amt text-caption text-text2">{extra}</span>}
          </label>
        );
      })}
    </div>
  );
}
