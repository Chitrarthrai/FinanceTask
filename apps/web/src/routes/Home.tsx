import { type CSSProperties, useMemo, useRef, useState } from "react";
import { lineCategory, pocketSpendByCategory, statusOf, useBudget, useCategories, useOpenTasks, useProfile, useRepeats, useTransactions, useUpdateTask, type BudgetData, type Task, type Transaction } from "@financetask/api";
import { addDays, addMonthsClamped, billsAhead, budgetOn, dayTitle, daysInMonth, dueLabel, errorText, formatMoney, formatMoneyShort, greeting, heroView, longDate, monthName, monthTitle, nth, percentOf, ranOutOn, settingsOn, shortDate, waitingBudget, weekdayDate, type HeroState, type LocalDate } from "@financetask/core";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { categoryColor, quoted } from "../lib/format";
import { isCopy, loadedAt } from "../lib/lastCopy";
import { transition } from "../lib/transition";
import { usePrefs } from "../lib/prefs";
import { useKeys } from "../lib/useKeys";
import { useTaskEdits } from "../lib/taskEdits";
import { useUndo } from "../lib/undo";
import { useOnline } from "../lib/useOnline";
import { useWide } from "../lib/useWide";
import { Icon } from "../ui/Icon";
import { MilkyWay } from "../ui/MilkyWay";
import { Notice } from "../ui/Notice";
import { Orb } from "../ui/Orb";
import { Rolling } from "../ui/Rolling";
import { Shell } from "../ui/Shell";
import { LoadFailed, LoadingRows, Stale } from "../ui/States";
import { Timeline } from "../ui/Timeline";
import { TransactionPanel } from "../ui/TransactionPanel";
import { TransactionRow } from "../ui/TransactionRow";
import { NewUser } from "./home/NewUser";
import { PastDetails, PastHero, PastRibbon } from "./home/PastDay";

const WEIGHT: Record<HeroState, number> = { normal: 700, warm: 500, over: 400, exhausted: 300, setup: 300 };
const TIP_TONE: Record<HeroState, string> = { normal: "text-success", warm: "text-success", over: "text-danger", exhausted: "text-warning", setup: "text-text2" };
const PRIORITY = { low: "var(--color-success)", medium: "var(--color-text2)", high: "var(--color-warning)", urgent: "var(--color-danger)" };

export function Home() {
  const qc = useQueryClient();
  const budget = useBudget();
  const profile = useProfile();
  const [adding, setAdding] = useState(false);
  const [landed, setLanded] = useState<Transaction | null>(null); // an entry that went into another month
  const wide = useWide();
  const online = useOnline();
  const b = budget.data;
  const first = profile.data?.fullName?.trim().split(/\s+/)[0];
  const setup = b?.health === "unconfigured";
  const hello = b && !setup ? greeting(new Date(), b.timezone) : "Welcome";

  // Looking back has its own place in the history, so Back returns to today, and any link to Home shows today again.
  const { key: visit, state } = useLocation();
  const looking = (state as { looking?: boolean } | null)?.looking === true;
  const pushed = useRef<string>(undefined);
  const navigate = useNavigate();
  const [picked, setPicked] = useState<LocalDate>();
  const past = b && !setup && looking && picked && picked < b.today && picked.slice(0, 7) === b.today.slice(0, 7) ? picked : undefined;
  const pick = (day: LocalDate) => {
    setPicked(day);
    // Once, not for every day a drag passes over.
    if (looking || day === b?.today || pushed.current === visit) return;
    pushed.current = visit;
    void navigate("/", { state: { looking: true } });
  };
  const leave = () => { pushed.current = undefined; void navigate(-1); };
  const shown = past ?? (b && !setup ? b.today : undefined);
  useKeys({
    t: past ? leave : undefined,
    arrowleft: shown && !shown.endsWith("-01") ? () => pick(addDays(shown, -1)) : undefined,
    arrowright: past ? () => pick(addDays(past, 1)) : undefined,
  });

  return (
    <Shell kicker={past && wide ? "Viewing a past day" : b ? longDate(b.today) : "\u00a0"} title={past && wide ? `Home · ${weekdayDate(past)}` : setup && wide ? "Home" : first ? `${hello}, ${first}` : hello} home={!past}
      actions={wide && !b && !budget.isError ? <span className="skeleton h-11 w-[143px] rounded-full!" aria-hidden="true" /> : wide && b && !past && !setup && <Link to="/transactions" className="glass flex h-11 items-center px-4 text-[13px] font-semibold" style={{ borderRadius: 999 }}>{monthTitle(b.today.slice(0, 7))}</Link>}
      onAdd={() => setAdding(true)}>
      {b && (budget.isError || isCopy(budget.dataUpdatedAt)) && <Stale time={budget.dataUpdatedAt ? loadedAt(budget.dataUpdatedAt, b.timezone) : null} onRetry={() => void qc.invalidateQueries()} />}
      {!b && (budget.isError || !online) ? (
        <LoadFailed what="your budget" error={budget.error} onRetry={() => void budget.refetch()} copy />
      ) : b && setup ? (
        <NewUser name={first} onAdd={() => (wide ? navigate("/transactions", { state: { add: "expense" } }) : setAdding(true))} />
      ) : b ? (
        <Dashboard b={b} past={past} onPick={pick} onLeave={leave} />
      ) : (
        <LoadingRows what="your budget" />
      )}
      {adding && b && <TransactionPanel currency={b.currency} timeZone={b.timezone} onClose={() => setAdding(false)} onSaved={(t) => setLanded(t.localDate.slice(0, 7) === b.today.slice(0, 7) ? null : t)} />}
      {landed && (
        <Notice action={`Show ${monthName(landed.localDate.slice(0, 7))}`} onAction={() => navigate(`/transactions?month=${landed.localDate.slice(0, 7)}`)} onClose={() => setLanded(null)}>
          {quoted(landed.title)} is in {monthTitle(landed.localDate.slice(0, 7))}.
        </Notice>
      )}
    </Shell>
  );
}

/** The timeline keeps its place in the tree on past days, so a drag or the keyboard focus survives the change of layout. */
function Dashboard({ b, past, onPick, onLeave }: { b: BudgetData; past?: LocalDate; onPick: (day: LocalDate) => void; onLeave: () => void }) {
  const day = b.timeline.find((d) => d.date === past);
  return (
    <>
      {past && <PastRibbon b={b} day={past} onBack={onLeave} />}
      <div className={`grid grid-cols-2 gap-4 lg:gap-5 ${day ? "max-lg:pb-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]" : "md:max-lg:grid-rows-[auto_auto_1fr] lg:grid-cols-12"}`}>
        {day ? <PastHero b={b} day={day} /> : <Today b={b} />}
        <div className={`col-span-2 grid min-w-0 ${day ? "lg:col-span-1" : "md:max-lg:row-start-4 lg:col-span-12 xl:col-span-6"}`}>
          <Timeline days={b.timeline} today={b.today} selected={past ?? b.today} onSelect={onPick} currency={b.currency}>
            {day && <PastDetails b={b} day={day} />}
          </Timeline>
        </div>
        {!day && (
          <>
            <Income b={b} />
            <Tile className="md:max-lg:row-start-2" label="Emergency fund" value={formatMoneyShort(b.emergencyRemaining, b.currency)} note={b.emergencyUsed > 0 ? `${formatMoneyShort(b.emergencyUsed, b.currency)} used this month` : b.emergencyRemaining === 0 ? "Nothing set aside yet" : "Untouched · used only if pocket money runs out"} />
            <WhereItWent b={b} />
            <BillsAhead b={b} />
            <NextUp b={b} />
            <Recent b={b} />
          </>
        )}
      </div>
    </>
  );
}

/** The month's money is gone. This is the only place that says by how much. */
function RanOut({ b, on, soon }: { b: BudgetData; on: LocalDate; /** A budget with money in it starts tomorrow. */ soon: boolean }) {
  const money = (m: number) => formatMoney(m, b.currency);
  const month = b.today.slice(0, 7);
  const next = addMonthsClamped(`${month}-01`, 1);
  const beyond = -b.poolRemaining - b.emergencyUsed;
  const fund = b.emergencyRemaining + b.emergencyUsed;
  const [title, detail] =
    fund === 0 ? ["There is no emergency fund to draw from", beyond > 0 ? `${money(beyond)} more is spent than the budget has.` : `${monthName(next.slice(0, 7))}'s budget starts on ${weekdayDate(next)}.`]
    : b.emergencyRemaining === 0 ? ["Your emergency fund is used up", beyond > 0 ? `${money(beyond)} more is spent than the budget and the fund together.` : `${monthName(next.slice(0, 7))}'s budget starts on ${weekdayDate(next)}.`]
    : [b.emergencyUsed > 0 ? `${money(b.emergencyUsed)} used from your emergency fund this month` : "Your emergency fund is untouched so far", `${money(b.emergencyRemaining)} left in it. New spending comes from there until ${soon ? "your new budget starts tomorrow" : `${monthName(next.slice(0, 7))}'s budget starts on ${weekdayDate(next)}`}.`];
  return (
    <>
      <p className="text-small text-text2">{monthName(month)}'s pocket money ran out on {weekdayDate(on)}.</p>
      <div className="flex flex-col gap-1 rounded-2xl border border-warning/40 bg-warning/15 px-3.5 py-3">
        <b className="amt text-small font-semibold">{title}</b>
        <span className="amt text-caption text-text2">{detail}</span>
      </div>
      {b.daysRemaining > 1 && b.tomorrowAllowance === 0 && <p className="text-small text-warning">⚠ Tomorrow also starts at {money(0)}</p>}
    </>
  );
}

/** Why a budget that starts tomorrow leaves nothing to spend. */
function whyNothing(b: BudgetData) {
  const day = addDays(b.today, 1);
  const next = budgetOn(b.plan, b.spends.filter((s) => s.localDate <= b.today), day);
  if (next.overCommittedBy > 0) return "Its costs and savings are more than the salary.";
  return next.poolRemaining < 0 ? `You've already spent more than it has for ${monthName(day.slice(0, 7))}.` : "It has no pocket money left.";
}

function Today({ b }: { b: BudgetData }) {
  const hero = heroView(b, b.currency);
  const short = (m: number) => formatMoneyShort(m, b.currency);
  const waiting = waitingBudget(b.plan, b.spends, b.today);
  const ranOut = hero.state === "exhausted" && b.overCommittedBy === 0 ? ranOutOn(b.plan, b.spends, b.today) : null;
  return (
    <section aria-label="Today" className="glass-raised col-span-2 flex overflow-x-clip flex-wrap items-center justify-center gap-x-7 gap-y-5 p-7 lg:flex-nowrap md:max-lg:col-span-1 md:max-lg:row-span-3 md:max-lg:p-5 lg:col-span-12 xl:col-span-6 xl:row-span-2">
      <Visual b={b} state={hero.state} fill={hero.fill} />
      <div className="@container flex min-w-60 flex-1 flex-col items-center gap-2 text-center lg:items-start lg:text-left">
        <p className="text-[15px] font-medium text-text2">{hero.label}</p>
        <p className="num amt whitespace-nowrap text-[clamp(40px,4.4vw,60px)] leading-tight tracking-tight lg:text-[length:var(--fit)]" style={{ "--fit": `clamp(30px, ${(165 / hero.amount.length).toFixed(1)}cqw, 60px)`, fontWeight: WEIGHT[hero.state], color: hero.state === "over" ? "var(--color-danger)" : undefined } as CSSProperties} aria-live="polite">
          <Rolling text={hero.amount} testId="hero-remaining" />
        </p>
        {ranOut ? <RanOut b={b} on={ranOut} soon={(waiting ?? 0) > 0} /> : <p className="amt text-small text-text2">{hero.detail}</p>}
        {waiting !== null && <p className="glass amt mt-1 px-3 py-2 text-caption font-semibold text-text2" style={{ borderRadius: 16 }}>Your new budget starts tomorrow: {short(waiting)} a day{waiting === 0 && <>. {whyNothing(b)} <Link className="link text-caption!" to="/settings/budget">See your budget</Link></>}</p>}
        {!ranOut && hero.tip && (waiting === null || hero.state === "exhausted") && <p className={`glass amt mt-1 px-3 py-2 text-caption font-semibold ${TIP_TONE[hero.state]}`} style={{ borderRadius: 16 }}>{hero.state === "normal" || hero.state === "warm" ? `↗ ${hero.tip}` : hero.tip}</p>}
        <dl className="mt-3 grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-end gap-x-4 text-left lg:w-auto lg:grid-cols-[auto_minmax(0,auto)_auto] lg:gap-x-5">
          {[
            ["Days left", String(b.daysRemaining)],
            ["Pocket left · start of today", short(Math.max(0, b.poolRemaining + b.spentToday))],
            ["Pool", short(b.pool)],
          ].map(([k, v]) => (
            <div key={k}><dt className="text-caption text-muted">{k}</dt><dd className={`num text-h3 font-bold ${k === "Days left" ? "" : "amt"}`}>{v}</dd></div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/** The orb or the Milky Way, with the switch between them. */
function Visual({ b, state, fill }: { b: BudgetData; state: HeroState; fill: number }) {
  const [{ hero }, setPrefs] = usePrefs();
  const month = b.today.slice(0, 7);
  const transactions = useTransactions(month);
  const categories = useCategories();
  const rows = useMemo(() => (transactions.data && categories.data ? pocketSpendByCategory(transactions.data, categories.data, b.today) : []), [transactions.data, categories.data, b.today]);
  const colors = useMemo(() => new Map(categories.data?.map((c) => [c.id, c.color])), [categories.data]);
  const shown = hero === "alternate" ? (Math.floor(Date.parse(b.today) / 86_400_000) % 2 ? "galaxy" : "orb") : hero;
  // Both views stand on a stage of one size, so switching moves nothing else on the page.
  return (
    <div className="relative flex w-full flex-none flex-col items-center gap-4 lg:w-[300px] lg:min-w-60 lg:shrink">
      <fieldset className="seg glass w-[200px]" style={{ borderRadius: 999 }}>
        <legend className="sr-only">Hero view</legend>
        {([["orb", "Orb"], ["galaxy", "Milky Way"]] as const).map(([v, l]) => (
          <label key={v} className="min-h-8! px-1! text-caption!"><input type="radio" name="hero" className="sr-only" checked={shown === v} onChange={() => transition("fade", () => setPrefs({ hero: v }))} />{l}</label>
        ))}
      </fieldset>
      {shown === "orb" ? <div className="grid h-[250px] place-items-center"><Orb state={state} fill={fill} size={220} /></div> : (transactions.isError && !transactions.data) || (categories.isError && !categories.data) ? (
        <p role="alert" className="py-10 text-center text-[13px] text-text2">Couldn't load the month, so the Milky Way is empty. Your allowance below is right.</p>
      ) : !transactions.data || !categories.data ? <div role="status" className="grid h-[250px] place-items-center"><span className="sr-only">Loading the Milky Way</span><span className="skeleton size-40 rounded-full!" /></div> : (
        <MilkyWay rows={rows} transactions={transactions.data} colors={colors} state={state} fill={fill} dayOfMonth={Number(b.today.slice(8))} currency={b.currency} width={300} height={250} />
      )}
    </div>
  );
}

function Tile({ label, value, note, className = "" }: { className?: string; label: string; value: string; note: string }) {
  return (
    <section className={`glass col-span-1 flex flex-col gap-1 px-5 py-4 md:max-lg:col-start-2 lg:col-span-6 xl:col-span-3 ${className}`}>
      <h2 className="text-[13px] font-medium text-text2">{label}</h2>
      <p className="num amt text-h2 font-bold">{value}</p>
      <p className="amt text-caption text-muted">{note}</p>
    </section>
  );
}

function salaryNote({ settings: { salaryDay }, today }: BudgetData) {
  if (!salaryDay) return "";
  const day = Math.min(salaryDay, daysInMonth(today)), now = Number(today.slice(8));
  return day === now ? " · salary due today" : ` · salary ${day < now ? "was due" : "due"} on the ${nth(day)}`;
}

/** Money received this month, not the salary in the budget. */
function Income({ b }: { b: BudgetData }) {
  const transactions = useTransactions(b.today.slice(0, 7));
  const income = transactions.data?.filter((t) => t.type === "income" && t.reviewStatus === "approved");
  const main = income?.reduce<(typeof income)[number] | undefined>((a, t) => (a && a.amount >= t.amount ? a : t), undefined);
  const note = transactions.isError && !income ? "Couldn't load" : !income ? "Loading…" : main ? `${main.title} credited ${shortDate(main.localDate)}` : `Nothing received yet${salaryNote(b)}`;
  return <Tile className="md:max-lg:row-start-1" label="Income this month" value={income ? formatMoneyShort(income.reduce((s, t) => s + t.amount, 0), b.currency) : "—"} note={note} />;
}

const card = "glass col-span-2 flex flex-col p-5 md:max-lg:col-span-1 lg:col-span-6";
const Head = ({ title, to, link }: { title: string; to?: string; link?: string }) => (
  <div className="flex min-h-9 items-center justify-between"><h2 className="font-semibold">{title}</h2>{to && <Link className="link" to={to}>{link}</Link>}</div>
);
const Note = ({ children }: { children: React.ReactNode }) => <p className="border-t border-border py-4 text-small text-text2">{children}</p>;
const Wait = ({ what }: { what: string }) => <LoadingRows what={what} rows={3} className="border-t border-border py-3" />;

function WhereItWent({ b }: { b: BudgetData }) {
  const month = b.today.slice(0, 7);
  const transactions = useTransactions(month);
  const categories = useCategories();
  const rows = transactions.data && categories.data ? pocketSpendByCategory(transactions.data, categories.data, b.today) : null;
  const near = rows?.filter((r) => r.limit && r.amount / r.limit >= 0.85) ?? [];
  return (
    <section className={card}>
      <Head title="Where it went" />
      {!rows && (transactions.isError || categories.isError) ? <Note>Couldn't load your spending.</Note> : !rows ? <LoadingRows what="your spending" rows={6} className="border-t border-border py-3" /> : rows.length === 0 ? <Note>No pocket money spent in {monthName(month)} yet.</Note> : (
        <ul className="mt-2 flex flex-col gap-2.5">
          {rows.slice(0, 8).map((r) => (
            <li key={r.id ?? "none"} className="grid grid-cols-[88px_1fr_auto] items-center gap-2.5 text-[13px]">
              <span className="truncate">{r.name}</span>
              <span className="h-2 overflow-hidden rounded-full bg-(--track)" aria-hidden="true">
                <span className="block h-full rounded-full" style={{ width: `${(r.amount / rows[0].amount) * 100}%`, background: categoryColor(r.color) }} />
              </span>
              <span className="num amt min-w-16 text-right font-semibold">{formatMoneyShort(r.amount, b.currency)}</span>
            </li>
          ))}
        </ul>
      )}
      {near.length > 0 && <div className="mt-3 grid gap-x-5 gap-y-2.5 lg:grid-cols-2">{near.map((r) => (
        <p key={r.id} className="flex items-center gap-2 text-[13px]">
          <span className="text-warning"><Icon name="warn" size={16} /></span>
          <b className="font-semibold">{r.name}</b>
          <span className="amt text-text2">{percentOf(r.amount, r.limit!)}% of {formatMoneyShort(r.limit!, b.currency)} · {r.amount > r.limit! ? "over limit" : "near limit"}</span>
        </p>
      ))}</div>}
    </section>
  );
}

function BillsAhead({ b }: { b: BudgetData }) {
  const transactions = useTransactions(b.today.slice(0, 7));
  const categories = useCategories();
  const repeats = useRepeats();
  const { fixed, variable } = settingsOn(b.plan, b.today);
  const bills = useMemo(() => {
    if (!transactions.data || !categories.data || !repeats.data) return null;
    const filed = [...fixed, ...variable].map((line) => lineCategory(line, categories.data)?.id ?? null);
    const costs = [...fixed.map((line) => ({ line, estimate: false })), ...variable.map((line) => ({ line, estimate: true }))].map((c, i) => {
      const id = filed[i];
      // Two costs in one category can't tell whose payment it was.
      const own = id !== null && filed.filter((x) => x === id).length === 1;
      return { ...c, categoryId: id, payments: own ? transactions.data.filter((t) => t.categoryId === id && t.type === "expense" && t.reviewStatus === "approved" && t.localDate <= b.today) : null };
    });
    return billsAhead(costs, repeats.data.flatMap((r) => (r.active && r.type === "expense" && r.frequency !== "none" ? [{ ...r, frequency: r.frequency }] : [])), b.today);
  }, [transactions.data, categories.data, repeats.data, fixed, variable, b.today]);
  const color = (id: string | null) => categoryColor(categories.data?.find((c) => c.id === id)?.color ?? null);
  const failed = [transactions, categories, repeats].some((q) => q.isError && !q.data);
  return (
    <section className={card}>
      <Head title="Bills coming up" to="/repeats" link="Repeats" />
      {!bills && failed ? <Note>Couldn't load your bills.</Note> : !bills ? <Wait what="your bills" /> : bills.length === 0 ? <Note>Nothing due in the next month. <Link className="link" to="/settings/costs">Add rent or a bill</Link> to see it here.</Note> : (
        <>
          <ul>
            {bills.slice(0, 4).map((x) => (
              <li key={x.key} className="flex min-h-[52px] items-center gap-3 border-t border-border">
                <span className="bead size-7" style={{ "--c": color(x.categoryId) } as React.CSSProperties} aria-hidden="true" />
                <span className="flex min-w-0 flex-1 flex-col"><span className="wrap-anywhere line-clamp-2 text-small font-medium">{x.name}</span><span className={`text-caption ${x.late ? "text-warning" : "text-muted"}`}>{x.note}</span></span>
                <span className="num amt text-small font-semibold">{formatMoneyShort(x.amount, b.currency)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-auto pt-2 text-caption text-text2">{bills.length > 4 && `${bills.length - 4} more after these. `}What your budget holds back is already out of today's amount.</p>
        </>
      )}
    </section>
  );
}

function NextUp({ b }: { b: BudgetData }) {
  const tasks = useOpenTasks(3);
  const { shown } = useTaskEdits();
  const complete = useUpdateTask();
  const undo = useUndo();
  const navigate = useNavigate();
  const busy = complete.isPending ? complete.variables.id : null;
  const finish = async (t: Task) => {
    try {
      await complete.mutateAsync({ id: t.id, patch: { status: "done" } });
      undo.offer({ title: `Done: “${t.title}”`, detail: t.repeat === "none" ? "It's off your list" : "The next one is on your list", run: async () => { await complete.mutateAsync({ id: t.id, patch: statusOf(t) }); } });
    } catch { /* shown below */ }
  };
  return (
    <section className={`${card} md:max-lg:col-start-2 md:max-lg:row-start-3`}>
      <Head title="Next up" to="/tasks" link="Tasks" />
      {tasks.isError && !tasks.data ? <Note>Couldn't load your tasks.</Note> : !tasks.data ? <Wait what="your tasks" /> : tasks.data.length === 0 ? <Note>Nothing waiting. Enjoy it.</Note> : tasks.data.map(shown).map((t) => (
        <div key={t.id} className="flex min-h-[60px] items-center gap-1 border-t border-border">
          <button type="button" className="round -ml-3" aria-label={`Mark "${t.title}" done`} disabled={busy !== null} onClick={() => void finish(t)}>
            <span className={`grid size-5 place-items-center rounded-[7px] border-2 border-borderStrong ${busy === t.id ? "bg-primary text-primaryOn" : ""}`}>
              {busy === t.id && <Icon name="check" size={14} />}
            </span>
          </button>
          <button type="button" className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 text-left" onClick={() => navigate("/tasks", { state: { openTask: t.id } })}>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="wrap-anywhere line-clamp-2 text-small font-medium">{t.title}</span>
              <span className="text-caption text-muted">{dueLabel(t.dueAt, b.timezone, b.today)}</span>
            </span>
            <span className="tag uppercase" style={{ "--tone": PRIORITY[t.priority] } as React.CSSProperties}>{t.priority}</span>
          </button>
        </div>
      ))}
      {complete.isError && <p role="alert" className="py-2 text-[13px] text-danger">Couldn't mark it done. {errorText(complete.error, "Try again.")}</p>}
    </section>
  );
}

function Recent({ b }: { b: BudgetData }) {
  const transactions = useTransactions(b.today.slice(0, 7));
  const categories = useCategories();
  return (
    <section className={`${card} md:max-lg:col-span-2!`}>
      <Head title="Recent" to="/transactions" link="Transactions" />
      {transactions.isError && !transactions.data ? <Note>Couldn't load your transactions.</Note> : !transactions.data ? <Wait what="your transactions" /> : transactions.data.length === 0 ? <Note>Nothing logged this month yet.</Note> : transactions.data.slice(0, 5).map((t) => (
        <TransactionRow key={t.id} t={t} category={categories.data?.find((c) => c.id === t.categoryId)} currency={b.currency} timeZone={b.timezone} when={t.localDate === b.today ? undefined : dayTitle(t.localDate, b.today).split(" · ")[0]} />
      ))}
    </section>
  );
}
