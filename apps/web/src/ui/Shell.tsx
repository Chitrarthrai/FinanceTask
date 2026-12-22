import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { usePrefs } from "../lib/prefs";
import { Brand } from "./Brand";
import { Icon } from "./Icon";

export const Aurora = () => <div className="aurora" aria-hidden="true" />;

const LINKS = [
  { to: "/", label: "Home", icon: "home" },
  { to: "/transactions", label: "Money", icon: "money" },
  { to: "/settings", label: "Settings", icon: "settings" },
] as const;

const dockLink = (l: (typeof LINKS)[number]) => (
  <NavLink key={l.to} to={l.to} end={l.to === "/"} className={({ isActive }) => `flex h-[52px] w-[66px] flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-semibold ${isActive ? "bg-(--pill) text-text" : "text-muted"}`}>
    <Icon name={l.icon} size={22} />
    {l.label}
  </NavLink>
);

/** Desktop rail, phone dock, and the page header. */
export function Shell({ kicker, title, actions, onAdd, children }: {
  kicker?: string;
  title: string;
  actions?: ReactNode;
  onAdd: () => void;
  children: ReactNode;
}) {
  const [prefs, setPrefs] = usePrefs();
  return (
    <>
      <Aurora />
      <a href="#main" className="btn sr-only z-20 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
      <nav aria-label="Main" className="glass-raised fixed bottom-6 left-4 top-6 z-10 hidden w-16 flex-col items-center gap-1 py-3 lg:flex">
        <span className="mb-2.5"><Brand /></span>
        {LINKS.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.to === "/"} title={l.label} aria-label={l.label} className={({ isActive }) => `grid size-11 place-items-center rounded-[14px] ${isActive ? "bg-(--pill) text-text" : "text-text2"}`}>
            <Icon name={l.icon} />
          </NavLink>
        ))}
        <button type="button" className="round mt-2 bg-primary text-primaryOn" aria-label="Add transaction" title="Add transaction" onClick={onAdd}><Icon name="plus" /></button>
      </nav>

      <main id="main" className="mx-auto flex max-w-[1400px] flex-col gap-5 px-4 pb-32 pt-6 lg:pb-10 lg:pl-28 lg:pr-8">
        <header className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            {kicker && <p className="text-[13px] text-text2">{kicker}</p>}
            <h1 className="font-display text-h2 font-semibold lg:text-[26px]">{title}</h1>
          </div>
          {actions}
          <button type="button" className="round glass" style={{ borderRadius: 999 }} aria-label="Hide amounts" aria-pressed={prefs.privacy} onClick={() => setPrefs({ privacy: !prefs.privacy })}>
            <Icon name={prefs.privacy ? "eyeOff" : "eye"} />
          </button>
        </header>
        {children}
      </main>

      <nav aria-label="Main" className="glass-raised fixed inset-x-4 bottom-4 z-10 grid h-[68px] grid-cols-4 items-center justify-items-center px-1.5 lg:hidden" style={{ borderRadius: 34 }}>
        {LINKS.slice(0, 2).map(dockLink)}
        <button type="button" aria-label="Add transaction" onClick={onAdd} className="-mt-7 grid size-[60px] cursor-pointer place-items-center rounded-full text-white" style={{ background: "radial-gradient(circle at 34% 28%, #fff 0%, var(--color-primary) 38%, #0E1C27 100%)", boxShadow: "0 10px 24px rgb(0 0 0 / .4), 0 0 0 4px var(--color-bg)" }}>
          <Icon name="plus" size={24} />
        </button>
        {LINKS.slice(2).map(dockLink)}
      </nav>
    </>
  );
}
