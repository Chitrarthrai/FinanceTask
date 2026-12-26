import { useId, useState } from "react";
import { passwordChecks } from "@financetask/core";

/** A new password, with its rules ticked off while typing. */
export function NewPassword({ label = "New password", value, email, disabled, onChange }: { label?: string; value: string; email?: string | null; disabled?: boolean; onChange: (v: string) => void }) {
  const id = useId();
  const [show, setShow] = useState(false);
  return (
    <div className="flex flex-col gap-2.5">
      <div className="label"><label htmlFor={id}>{label}</label>
        <span className="flex gap-2">
          <input id={id} className="field flex-1" type={show ? "text" : "password"} autoComplete="new-password" required disabled={disabled} aria-describedby={`${id}-rules`} value={value} onChange={(e) => onChange(e.target.value)} />
          <button type="button" className="btn btn-outline min-h-[52px]!" disabled={disabled} aria-pressed={show} aria-label="Show password" onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
        </span>
      </div>
      <ul id={`${id}-rules`} className="flex flex-col gap-1.5 text-caption">
        {passwordChecks(value, email).map((c) => <li key={c.label} className={c.ok ? "text-success" : "text-text2"}><span aria-hidden="true">{c.ok ? "✓" : "○"} </span>{c.label}<span className="sr-only">{c.ok ? ", done" : ", not yet"}</span></li>)}
        <li className="text-text2"><span aria-hidden="true">○ </span>A long phrase is stronger than symbols</li>
      </ul>
    </div>
  );
}
