import { useState } from "react";
import { useSaveProfile, type BudgetData, type Profile } from "@financetask/api";
import { leftToday, errorText, formatMoney, type CurrencyCode } from "@financetask/core";
import { transition } from "../../lib/transition";
import { ACCENTS, HEROES, THEMES, usePrefs, VISUALS } from "../../lib/prefs";
import { symbolOf } from "../../ui/entry";
import { Icon } from "../../ui/Icon";
import { RemindersSettings } from "./Reminders";
import { Failure, Head, panel, Saved, toned } from "./parts";

const BLEND = { ai: ["#1F4E79", "#86B6DB"], matcha: ["#3D6B2F", "#9DC88A"], fuji: ["#5B4B8A", "#B7A8E0"], sakura: ["#9A4659", "#EBAAB7"] };
const CURRENCIES: Record<CurrencyCode, string> = { INR: "Indian rupee", USD: "US dollar", EUR: "Euro", GBP: "British pound", JPY: "Japanese yen", AUD: "Australian dollar" };
const offset = (zone: string) => new Intl.DateTimeFormat("en", { timeZone: zone, timeZoneName: "longOffset" }).formatToParts(new Date()).find((x) => x.type === "timeZoneName")?.value.replace("GMT", "UTC") ?? "";

export function PreferencesSection({ p, b }: { p: Profile; b?: BudgetData }) {
  const [prefs, setPrefs] = usePrefs();
  const save = useSaveProfile();
  const [next, setNext] = useState<CurrencyCode | null>(null);
  const now = p.currency as CurrencyCode;
  const [zones] = useState(() => [...new Set([p.timezone, ...Intl.supportedValuesOf("timeZone")])]);
  const change = (c: { timezone?: string; currency?: string; weekStart?: 0 | 1 }) => save.mutate(c, { onSuccess: () => setNext(null) });

  return (
    <>
      <Head title="Preferences" />
      <Choice name="theme" legend="Theme" options={THEMES} labels={{ system: "System", light: "Light", dark: "Dark", money: "Money" }} value={prefs.theme} onChange={(theme) => transition("reveal", () => setPrefs({ theme }))} hint="Money: a dark ground whose aurora mixes colours by how today is going. Text and buttons don't change." />
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium text-text2">Accent</legend>
        <div className="flex flex-wrap gap-2">
          {ACCENTS.map((a) => (
            <label key={a} className="cp" data-on={prefs.accent === a}>
              <input type="radio" name="accent" checked={prefs.accent === a} onChange={() => transition("fade", () => setPrefs({ accent: a }))} />
              <span className="bead size-[18px]" style={{ "--c": `light-dark(${BLEND[a][0]}, ${BLEND[a][1]})` } as React.CSSProperties} aria-hidden="true" />
              {prefs.accent === a && <Icon name="check" size={14} />}
              {a[0].toUpperCase() + a.slice(1)}
            </label>
          ))}
        </div>
      </fieldset>
      <Choice name="hero" legend="Home hero" options={HEROES} labels={{ orb: "Orb", galaxy: "Milky Way", alternate: "Alternate" }} value={prefs.hero} onChange={(hero) => setPrefs({ hero })} hint="Milky Way: your categories orbit today's money. Alternate shows a different one each day." />
      <Choice name="visuals" legend="Visuals" options={VISUALS} labels={{ full: "Full", lite: "Lite", off: "Still" }} value={prefs.visuals} onChange={(visuals) => setPrefs({ visuals })} hint="Lite: a still aurora, a static orb, no blur. Still: no motion at all, on a plain background. Motion also stops when your device asks for less of it." />
      <label className="flex min-h-[52px] items-center justify-between gap-3">
        <span><span className="block text-small">Privacy mode</span><span className="block text-caption text-text2">Hides every amount behind ••••</span></span>
        <input type="checkbox" role="switch" className="switch" checked={prefs.privacy} onChange={(e) => setPrefs({ privacy: e.target.checked })} />
      </label>
      <Choice name="week" legend="Week starts on" options={["1", "0"]} labels={{ 1: "Monday", 0: "Sunday" }} value={((save.isPending ? save.variables.weekStart : undefined) ?? p.weekStart ?? 1) === 0 ? "0" : "1"} disabled={save.isPending} onChange={(d) => change({ weekStart: d === "0" ? 0 : 1 })} hint="How the task calendar lays out its weeks." />
      <div className="grid items-start gap-2.5 sm:grid-cols-2">
        <label className="label">Currency symbol
          <select className="field" value={next ?? now} disabled={save.isPending} onChange={(e) => { save.reset(); setNext(e.target.value === now ? null : (e.target.value as CurrencyCode)); }}>{(Object.keys(CURRENCIES) as CurrencyCode[]).map((c) => <option key={c} value={c}>{symbolOf(c)} {CURRENCIES[c]}</option>)}</select>
          <span className="text-caption font-normal">Changes the symbol only, never converts</span>
        </label>
        <label className="label">Time zone
          <select className="field" value={p.timezone} disabled={save.isPending} onChange={(e) => { setNext(null); change({ timezone: e.target.value }); }}>{zones.map((z) => <option key={z} value={z}>{z === p.timezone ? `${z} (${offset(z)})` : z}</option>)}</select>
          <span className="text-caption font-normal">Decides when your day starts and ends</span>
        </label>
      </div>
      {next && (
        <div role="group" aria-labelledby="currency-change" className={panel} style={toned("warn")}>
          <b id="currency-change" className="text-small font-semibold">Only the symbol changes. Nothing is converted.</b>
          <p className="text-small text-text2">If you've moved countries, update your budget numbers yourself.</p>
          {b && (
            <dl className="overflow-hidden rounded-[14px] border border-inherit">
              {([["Salary", b.settings.monthlySalary], ["Left today", leftToday(b)], ["Emergency fund", b.settings.emergencyFund]] as const).map(([k, v], i) => (
                <div key={k} className={`flex min-h-10 items-center justify-between gap-3 border-inherit px-3 ${i ? "border-t" : ""}`}><dt className="text-small text-text2">{k}</dt><dd className="num amt text-right text-small">{formatMoney(v, now)} → <b className="font-semibold">{formatMoney(v, next)}</b></dd></div>
              ))}
            </dl>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn min-h-11!" disabled={save.isPending} onClick={() => change({ currency: next })}>{save.isPending ? "Saving…" : `Show amounts with ${symbolOf(next)}`}</button>
            <button type="button" className="btn btn-outline min-h-11!" disabled={save.isPending} onClick={() => setNext(null)}>Keep {symbolOf(now)}</button>
          </div>
        </div>
      )}
      <Failure>{save.error && `Not saved. ${errorText(save.error, "Try again.")}`}</Failure>
      <Saved show={save.isSuccess && !next} />
      <p className="text-caption text-text2">Preferences save as you change them. Currency, time zone and the start of the week follow your account; the rest stay on this device.</p>
      <RemindersSettings p={p} />
    </>
  );
}

function Choice<T extends string>({ name, legend, options, labels, value, onChange, hint, disabled }: { hint: string; disabled?: boolean; name: string; legend: string; options: readonly T[]; labels: Record<T, string>; value: T; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] font-medium text-text2">{legend}</legend>
      <div className="seg glass w-full max-w-[460px]" style={{ borderRadius: 999 }}>
        {options.map((o) => <label key={o}><input type="radio" name={name} className="sr-only" checked={value === o} disabled={disabled} onChange={() => onChange(o)} />{labels[o]}</label>)}
      </div>
      <p className="mt-1.5 text-caption text-text2">{hint}</p>
    </fieldset>
  );
}
