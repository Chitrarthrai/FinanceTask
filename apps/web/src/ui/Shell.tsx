import { useEffect, useRef, useState, type ReactNode } from "react";
import { useBudget, useWaiting } from "@financetask/api";
import { formatMoney, heroView, leftToday, moodOf } from "@financetask/core";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { aiOn, useAskAssistant } from "../lib/assistant";
import { usePrefs } from "../lib/prefs";
import { useTitle } from "../lib/useTitle";
import { useKeys } from "../lib/useKeys";
import { useRoomy, useWide } from "../lib/useWide";
import { Bell } from "./Bell";
import { Brand } from "./Brand";
import { CommandBar } from "./CommandBar";
import { Icon } from "./Icon";
import { EntriesWaiting } from "./EntriesWaiting";
import { NotesWaiting } from "./NotesWaiting";
import { TasksWaiting } from "./TasksWaiting";
import { DOCK, PAGES, RAIL, tabsOf, type Page } from "./pages";

export const Aurora = () => <div className="aurora" aria-hidden="true" />;

/** The page, or the one it belongs to. */
const homeOf = (pathname: string) => PAGES.find((p) => p.to === pathname)?.within ?? pathname;

/** A dock page stays marked on each of the pages in its tabs. */
function DockLink({ l }: { l: Page }) {
  const pathname = homeOf(useLocation().pathname);
  const inside = tabsOf(pathname).includes(l);
  return (
    <NavLink to={l.to} end={l.to === "/"} className={({ isActive }) => `flex h-[52px] w-full max-w-[66px] flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-semibold ${isActive || inside ? "bg-(--pill) text-text" : "text-muted"}`}>
      <Icon name={l.icon} size={22} />
      {l.dock}
    </NavLink>
  );
}

/** How many wait in Review. */
function Badge() {
  const n = useWaiting().data?.length ?? 0;
  return n === 0 ? null : <span className="num grid h-[18px] min-w-[18px] place-items-center rounded-full bg-primary px-1 text-[11px] font-bold text-primaryOn">{n}<span className="sr-only"> waiting</span></span>;
}

/** Phone: the pages that share a place in the dock. Desktop has them in the rail. */
function Tabs() {
  const pathname = homeOf(useLocation().pathname);
  const tabs = tabsOf(pathname);
  // Five tabs don't fit a phone: the one you are on is brought into view.
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = bar.current;
    if (!nav) return;
    const show = () => { const on = nav.querySelector<HTMLElement>("[aria-current]"); if (on) nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2; };
    show();
    // The badge and the font arrive later and make the tabs wider.
    if (typeof ResizeObserver === "undefined") return;
    const sizes = new ResizeObserver(show);
    for (const tab of nav.children) sizes.observe(tab);
    return () => sizes.disconnect();
  }, [pathname]);
  if (tabs.length === 0) return null;
  return (
    <nav ref={bar} aria-label={tabs[0].tab!.of} className={`glass ${tabs.length > 3 ? "strip" : ""} relative flex gap-0.5 p-1 lg:hidden`} style={{ borderRadius: 999 }}>
      {tabs.map((m) => <NavLink key={m.to} to={m.to} aria-current={m.to === pathname ? "page" : undefined} className={() => `flex min-h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-semibold ${m.to === pathname ? "bg-(--pill) text-text shadow-[inset_0_0_0_1px_var(--color-primary)]" : "text-text2"}`}>{m.tab!.label}{m.to === "/review" && <Badge />}</NavLink>)}
    </nav>
  );
}

/** Stays on top. Once the page scrolls it becomes one small floating group, and keeps its first height so the page below doesn't jump. */
function TopBar({ as: Tag = "div", className, children }: { as?: "header" | "div"; className: string; children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);
  const [small, setSmall] = useState(false);
  /** Its height before it got small. Kept until it has grown back; 0 is its own height. */
  const [held, setHeld] = useState(0);
  useEffect(() => {
    if (small || !held) return;
    const t = setTimeout(() => setHeld(0), 500);
    return () => clearTimeout(t);
  }, [small, held]);
  useEffect(() => {
    const look = () => {
      const scrolled = window.scrollY > 12;
      if (scrolled) setHeld((h) => h || bar.current?.offsetHeight || 0);
      setSmall(scrolled);
    };
    look();
    window.addEventListener("scroll", look, { passive: true });
    return () => window.removeEventListener("scroll", look);
  }, []);
  return <Tag className="topbar" data-compact={small || undefined} style={held ? { height: held } : undefined}><div ref={bar} className={className}>{children}</div></Tag>;
}

const Plain = ({ className, children }: { as?: "header"; className: string; children: ReactNode }) => <header className={className}>{children}</header>;

/** Desktop rail, phone dock, and the page header. */
export function Shell({ kicker, title, actions, home, back, onAdd, onNew, children }: {
  kicker?: string;
  title: string;
  actions?: ReactNode;
  /** Home on today shows the number itself, so it doesn't get the "left today" pill. */
  home?: boolean;
  /** Phone: the page this one was opened from. */
  back?: { to: string; label: string };
  /** Phone: open the add sheet here. On desktop, adding always happens on the Money page. */
  onAdd: () => void;
  /** Desktop: the Money page puts the cursor straight into its add line. */
  onNew?: (type: "expense" | "income") => void;
  children: ReactNode;
}) {
  const [prefs, setPrefs] = usePrefs();
  const wide = useWide();
  const here = useLocation().pathname;
  useTitle(PAGES.find((p) => p.to === here || (p.to !== "/" && here.startsWith(`${p.to}/`)))?.label ?? title);
  const tablet = useRoomy() && !wide;
  const budget = useBudget(), b = budget.data;
  const hero = b && heroView(b, b.currency);
  const left = b ? leftToday(b) : 0;
  const gone = hero?.state === "exhausted";
  const mood = prefs.theme === "money" && b && hero ? moodOf(hero.state, b.timeline, b.today) : undefined;

  const navigate = useNavigate();
  const add = onNew ?? ((type: "expense" | "income") => navigate("/transactions", { state: { add: type } }));
  useKeys({ n: wide ? () => add("expense") : undefined, i: wide ? () => add("income") : undefined });

  useEffect(() => {
    if (mood) document.documentElement.dataset.mood = mood;
    return () => { delete document.documentElement.dataset.mood; };
  }, [mood]);

  const ask = useAskAssistant();
  const tools = (
    <>
      {aiOn() && !wide && <button type="button" className="round glass" style={{ borderRadius: 999 }} aria-label="Assistant" onClick={() => ask()}><Icon name="ai" /></button>}
      <Bell />
      <button type="button" className="round glass" style={{ borderRadius: 999 }} aria-label="Hide amounts" aria-pressed={prefs.privacy} onClick={() => setPrefs({ privacy: !prefs.privacy })}>
        <Icon name={prefs.privacy ? "eyeOff" : "eye"} />
      </button>
    </>
  );

  // A tablet has a row of its own for the bar, so there the title scrolls away.
  const Header = tablet ? Plain : TopBar;

  return (
    <>
      <Aurora />
      <a href="#main" className="btn sr-only z-20 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
      <nav aria-label="Main" className="glass-raised fixed bottom-6 left-4 top-6 z-10 hidden w-[66px] flex-col items-center gap-1 py-3 lg:flex">
        <span className="mb-2.5 grid size-11 place-items-center"><Brand /></span>
        <button type="button" aria-label="New expense" onClick={() => add("expense")} className="rail relative mb-2 grid size-11 cursor-pointer place-items-center rounded-[14px] bg-primary text-primaryOn">
          <Icon name="plus" />
          <span className="tip glass-overlay text-text" aria-hidden="true">New expense · N</span>
        </button>
        {RAIL.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.to === "/"} className={({ isActive }) => `rail relative grid size-11 flex-none place-items-center rounded-[14px] ${l.to === "/settings" ? "mt-auto" : ""} ${isActive ? "bg-(--pill) text-text" : "text-text2 hover:text-text"}`}>
            <Icon name={l.icon} />
            {l.to === "/review" && <span className="absolute -right-0.5 -top-0.5"><Badge /></span>}
            <span className="sr-only">{l.label}</span>
            <span className="tip glass-overlay" aria-hidden="true">{l.label}</span>
          </NavLink>
        ))}
        {aiOn() && <button type="button" onClick={() => ask()} className="rail relative grid size-11 flex-none cursor-pointer place-items-center rounded-[14px] text-text2 hover:text-text"><Icon name="ai" /><span className="sr-only">Assistant</span><span className="tip glass-overlay" aria-hidden="true">Assistant</span></button>}
      </nav>

      <main id="main" className="flex flex-col gap-5 px-4 pb-32 pt-6 md:px-6 lg:pb-10 lg:pl-28 lg:pr-8">
        {tablet && (
          <TopBar className="flex items-center gap-3">
            <span className="grid size-10 flex-none place-items-center"><Brand /></span>
            <b className="at-top mr-auto font-display text-[17px] font-semibold">FinanceTask</b>
            <div className="w-[320px]"><CommandBar /></div>
            {tools}
          </TopBar>
        )}
        <Header as="header" className="flex flex-wrap items-center gap-x-4 gap-y-3 lg:flex-nowrap">
          {back && <Link to={back.to} aria-label={back.label} className="at-top round -mr-2"><Icon name="back" /></Link>}
          <div className="page-title min-w-0 flex-1 lg:min-w-[220px] lg:max-w-[40%] lg:flex-initial">
            {kicker && <p className="text-[13px] text-text2">{kicker}</p>}
            <h1 tabIndex={-1} className="wrap-anywhere font-display text-[24px] outline-none font-semibold tracking-tight lg:text-[26px]">{title}</h1>
          </div>
          {wide && <div className="flex flex-1 justify-center"><CommandBar /></div>}
          {!home && b && hero && hero.state !== "setup" && (
            <Link to="/" className="left-today group whitespace-nowrap text-[13px] font-semibold max-sm:order-first max-sm:flex max-sm:basis-full max-sm:justify-center">
              <span className="glass flex h-9 items-center gap-2 px-3.5" style={{ borderRadius: 999 }}>
              <span className={`size-2.5 rounded-full ${gone ? "bg-warning" : "bg-primary"}`} style={{ boxShadow: `0 0 8px var(--color-${gone ? "warning" : "primary"})` }} aria-hidden="true" />
              <span><span className="num amt">{formatMoney(Math.abs(left), b.currency)}</span> {left < 0 ? "over today" : "left today"}{wide && gone && b.emergencyUsed > 0 && b.emergencyRemaining > 0 && <span className="max-xl:hidden"> · using emergency fund</span>}</span>
              </span>
            </Link>
          )}
          {/* Its place is kept while it loads, so the page below doesn't jump. */}
          {!home && !b && !budget.isError && <span aria-hidden="true" className="skeleton h-9 w-[172px] rounded-full! max-sm:order-first max-sm:mx-[calc(50%-86px)]" />}
          {!tablet && tools}
          {actions && <div className="at-top contents">{actions}</div>}
        </Header>
        <Tabs />
        <EntriesWaiting />
        <TasksWaiting />
        <NotesWaiting />
        {children}
      </main>

      <nav aria-label="Main" className="glass-raised fixed inset-x-4 bottom-4 z-10 mx-auto grid h-[68px] max-w-[666px] grid-cols-5 items-center justify-items-center px-1.5 lg:hidden" style={{ borderRadius: 34 }}>
        {DOCK.slice(0, 2).map((l) => <DockLink key={l.to} l={l} />)}
        {tablet ? <button type="button" aria-label="Add transaction" onClick={onAdd} className="flex h-[52px] w-full max-w-[66px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-semibold text-muted"><Icon name="plus" size={22} />Add</button> : <button type="button" aria-label="Add transaction" onClick={onAdd} className="-mt-7 grid size-[60px] cursor-pointer place-items-center rounded-full text-white" style={{ background: "radial-gradient(circle at 34% 28%, #fff 0%, var(--color-primary) 38%, #0E1C27 100%)", boxShadow: "0 10px 24px rgb(0 0 0 / .4), 0 0 0 4px var(--color-bg)" }}>
          <Icon name="plus" size={24} />
        </button>}
        {DOCK.slice(2).map((l) => <DockLink key={l.to} l={l} />)}
      </nav>
    </>
  );
}
