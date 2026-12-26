import { Link, useNavigate } from "react-router-dom";
import { EntryCard, EntryFrame } from "../ui/EntryFrame";
import { Shell } from "../ui/Shell";

/** An address that leads nowhere. Signed in, the menus stay. */
export function NotFound({ out }: { out?: boolean }) {
  const navigate = useNavigate();
  if (out) return (
    <EntryFrame>
      <main className="mx-auto flex w-full max-w-[460px] flex-1 items-center">
        <EntryCard icon="search" title="This page doesn't exist">
          <p className="text-text2">The link may be old or mistyped.</p>
          <div className="flex flex-wrap gap-2"><Link to="/" className="btn">Go to the start page</Link><Link to="/login" className="btn btn-text">Sign in</Link></div>
        </EntryCard>
      </main>
    </EntryFrame>
  );
  return (
    <Shell title="Page not found" onAdd={() => navigate("/transactions", { state: { add: true } })}>
      <div className="max-w-[460px]">
        <EntryCard h="h2" icon="search" title="This page doesn't exist">
          <p className="text-text2">The link may be old, or the page may have moved. Nothing in your account changed.</p>
          <Link to="/" className="btn">Go to Home</Link>
          <p className="flex flex-wrap gap-x-4 text-small">{[["Transactions", "/transactions"], ["Tasks", "/tasks"], ["Settings", "/settings"]].map(([l, to]) => <Link key={to} to={to} className="link inline-flex min-h-11 items-center">{l}</Link>)}</p>
        </EntryCard>
      </div>
    </Shell>
  );
}
