import { side } from "../lib/side";
import { useState, type ReactNode } from "react";
import { signOut, useApiClient, useBudget, useProfile, useSaveBudget } from "@financetask/api";
import { clock, errorText, type BudgetSettings } from "@financetask/core";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { useBudgetDraft } from "../lib/budgetDraft";
import { changesIn, parseBudget, toForm, type Form } from "../lib/budgetForm";
import { isCopy, loadedAt } from "../lib/lastCopy";
import { useOnline } from "../lib/useOnline";
import { useWide } from "../lib/useWide";
import { Icon } from "../ui/Icon";
import { DemoBanner } from "../ui/Demo";
import { Shell } from "../ui/Shell";
import { LoadFailed, LoadingRows, Stale } from "../ui/States";
import { DeleteAccount } from "./settings/DeleteAccount";
import { DataSection, DevicesSection, PasswordSection, ProfileSection } from "./settings/Account";
import { BudgetSection, CostsSection, type SaveState } from "./settings/Budget";
import { card, Failure } from "./settings/parts";
import { PreferencesSection } from "./settings/Preferences";

const SECTIONS = [
  { id: "profile", label: "Profile", about: "Name, photo", icon: "user" },
  { id: "budget", label: "Budget", about: "Salary, savings, emergency fund", icon: "money" },
  { id: "costs", label: "Fixed costs", about: "Rent, maid, insurance", icon: "calendar" },
  { id: "bills", label: "Changing bills", about: "Electricity, internet", icon: "bolt" },
  { id: "prefs", label: "Preferences", about: "Theme, privacy, currency, week", icon: "settings" },
  { id: "security", label: "Security", about: "Password, signing out", icon: "lock" },
  { id: "data", label: "Data", about: "Export, delete account", icon: "report" },
] as const;

const Unsaved = () => <span className="tag ml-auto" style={{ "--tone": "var(--color-warning)" } as React.CSSProperties}>Unsaved</span>;

/** One page per section. Phones get the menu as its own page; on desktop it stays at the side, starting at Budget. */
export function Settings() {
  const { section } = useParams();
  const wide = useWide();
  const navigate = useNavigate();
  const profile = useProfile();
  const budget = useBudget();
  const saveBudget = useSaveBudget();
  const [draft, setDraft] = useBudgetDraft();
  const [state, setState] = useState<SaveState>({ at: "idle" });
  const p = profile.data, b = budget.data;

  const at = section ?? (wide ? "budget" : null);
  const known = SECTIONS.find((s) => s.id === (at === "devices" ? "security" : at === "delete" ? "data" : at));
  if (at && !known) return <Navigate to="/settings" replace />;

  const form = draft ?? (b && toForm(b.settings));
  const unsaved = !!(draft && b && changesIn(draft, b.settings).total > 0);
  const change = (c: Partial<Form>) => {
    if (!form || !b) return;
    const next = { ...form, ...c };
    // Back to what is saved, with nothing left to undo: no longer a draft.
    setDraft(changesIn(next, b.settings).total === 0 && ![...next.fixed, ...next.variable].some((l) => l.removed) ? null : next);
    setState({ at: "idle" });
  };
  const save = async () => {
    if (!form || !b) return;
    let input: BudgetSettings;
    try { input = parseBudget(form); } catch (e) { return setState({ at: "wrong", why: errorText(e, "Check the amounts.") }); }
    // Without a salary there is no budget: saving that would wipe it from tomorrow.
    if (input.monthlySalary === 0) return setState({ at: "wrong", why: "Salary: enter an amount above 0." });
    setState({ at: "saving" });
    try {
      await saveBudget.mutateAsync(input);
      setDraft(null);
      setState({ at: "saved", time: clock(new Date().toISOString(), b.timezone) });
    } catch (e) {
      // Only an answer from the server proves nothing was saved.
      setState({ at: "failed", why: errorText(e, ""), refused: Number((e as { status?: number }).status) >= 400 });
    }
  };

  const withProfile = (show: (x: NonNullable<typeof p>) => ReactNode) => (p ? show(p) : <Waiting query={profile} what="your profile" />);
  const budgetProps = b && form && { b, form, change, state };
  const body = () => {
    switch (at) {
      case "profile": return withProfile((x) => <ProfileSection p={x} />);
      case "prefs": return withProfile((x) => <PreferencesSection p={x} b={b} />);
      case "security": return withProfile((x) => <PasswordSection p={x} />);
      case "devices": return withProfile((x) => <DevicesSection demo={x.isDemo} />);
      case "data": return withProfile((x) => <DataSection demo={x.isDemo} timeZone={x.timezone} />);
      case "delete": return withProfile((x) => <DeleteAccount p={x} />);
      default:
        if (!budgetProps) return <Waiting query={budget} what="your budget" copy />;
        if (at === "budget") return <BudgetSection {...budgetProps} onSave={() => void save()} onDiscard={() => { setDraft(null); setState({ at: "idle" }); }} onDone={() => setState({ at: "idle" })} />;
        return <CostsSection key={at} kind={at === "costs" ? "fixed" : "variable"} {...budgetProps} />;
    }
  };

  return (
    <Shell
      kicker={wide ? "Settings" : undefined}
      title={wide || !known ? "Settings" : at === "devices" ? "Signed in" : at === "delete" ? "Delete account" : known.label}
      back={wide || !at ? undefined : at === "devices" ? { to: "/settings/security", label: "Back to Security" } : at === "delete" ? { to: "/settings/data", label: "Back to Data" } : { to: "/settings", label: "Back to Settings" }}
      onAdd={() => navigate("/transactions", { state: { add: true } })}
    >
      {at && <DemoBanner />}
      <div className="grid items-start gap-6 lg:grid-cols-[220px_minmax(0,1200px)]">
        {wide && (
          <nav ref={side} aria-label="Settings sections" className="side glass flex flex-col gap-0.5 rounded-[22px]! p-2">
            {SECTIONS.map((s) => (
              <Link key={s.id} to={`/settings/${s.id}`} aria-current={s === known ? "page" : undefined} className={`flex h-11 items-center rounded-[14px] px-3 text-small ${s === known ? "bg-(--pill) font-semibold" : "font-medium"}`}>{s.label}{s.id === "budget" && unsaved && <Unsaved />}</Link>
            ))}
          </nav>
        )}
        {at ? (
          <div className="flex min-w-0 flex-col gap-4">
            {b && (budget.isError || isCopy(budget.dataUpdatedAt)) && <Stale time={budget.dataUpdatedAt ? loadedAt(budget.dataUpdatedAt, b.timezone) : null} onRetry={() => { void budget.refetch(); void profile.refetch(); }} />}
            <section className={card}>{body()}</section>
          </div>
        ) : <Menu unsaved={unsaved} />}
      </div>
    </Shell>
  );
}

function Menu({ unsaved }: { unsaved: boolean }) {
  const client = useApiClient();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const leave = async () => {
    setBusy(true);
    try { await signOut(client); } catch (e) { setError(errorText(e, "Couldn't sign out")); setBusy(false); }
  };
  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Settings sections" className="glass px-4 py-1.5">
        {SECTIONS.map((s, i) => (
          <Link key={s.id} to={`/settings/${s.id}`} className={`flex min-h-[60px] items-center gap-3 ${i ? "border-t border-border" : ""}`}>
            <span className="text-text2"><Icon name={s.icon} /></span>
            <span className="flex min-w-0 flex-1 flex-col"><span className="text-small font-semibold">{s.label}</span><span className="text-caption text-text2">{s.about}</span></span>
            {s.id === "budget" && unsaved && <Unsaved />}
            <span className="text-text2"><Icon name="next" /></span>
          </Link>
        ))}
      </nav>
      <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void leave()}>{busy ? "Signing out…" : "Sign out of this device"}</button>
      <Failure>{error}</Failure>
    </div>
  );
}

const Waiting = ({ query, what, copy }: { query: { error: Error | null; refetch: () => unknown }; what: string; /** The kept copy has this. */ copy?: boolean }) => (
  // Offline, the tries take up to half a minute to run out: say so at once.
  !useOnline() || query.error ? <LoadFailed what={what} error={query.error} onRetry={() => void query.refetch()} copy={copy} className="" /> : <LoadingRows what={what} rows={4} className="" />
);
