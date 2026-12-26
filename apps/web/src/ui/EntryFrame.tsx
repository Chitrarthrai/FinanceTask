import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Brand } from "./Brand";
import { Icon, type IconName } from "./Icon";
import { Aurora } from "./Shell";

export const LegalLinks = () => <><Link className="link" to="/terms">Terms</Link> and <Link className="link" to="/privacy">Privacy notice</Link></>;

/** The page around everything that comes before the app: the start page, signing in, the legal pages. */
export function EntryFrame({ children, action, wide = "max-w-[1208px]" }: { children: ReactNode; action?: ReactNode; wide?: string }) {
  return (
    <>
      <Aurora />
      {/* The glow of the Milky Way may reach past the edge of a phone. */}
      <div className="overflow-x-clip"><div className={`mx-auto flex min-h-dvh ${wide} flex-col gap-8 px-4 py-5 lg:px-8 lg:py-7`}>
        <header className="flex min-h-11 items-center justify-between gap-3">
          <Link to="/" className="flex min-w-0 items-center gap-3"><Brand /><span className="font-display text-h3 font-bold">FinanceTask</span></Link>
          <span className="flex flex-none items-center gap-1.5 sm:gap-3">{action}</span>
        </header>
        {children}
        <footer className="mt-auto flex flex-wrap gap-x-5 border-t border-border pt-3 text-caption text-text2">
          <Link className="inline-flex min-h-11 items-center" to="/terms">Terms of use</Link><Link className="inline-flex min-h-11 items-center" to="/privacy">Privacy</Link>
        </footer>
      </div></div>
    </>
  );
}

/** One message with its next step: check your inbox, a link that no longer works, a page that doesn't exist. */
export function EntryCard({ icon, tone = "var(--color-primary)", title, children, h: H = "h1" }: { icon: IconName; tone?: string; title: string; children: ReactNode; h?: "h1" | "h2" }) {
  return (
    <section className="glass-overlay flex w-full flex-col items-start gap-4 p-6 sm:p-7" style={{ borderRadius: 28 }}>
      <span className="grid size-14 place-items-center rounded-[18px]" style={{ color: tone, background: `color-mix(in srgb, ${tone} 16%, transparent)` }}><Icon name={icon} size={26} /></span>
      <H className="font-display text-h2 font-semibold">{title}</H>
      {children}
    </section>
  );
}
