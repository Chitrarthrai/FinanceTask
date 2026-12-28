import { useState } from "react";
import { signOut, useApiClient, useBudget } from "@financetask/api";
import { formatMoney } from "@financetask/core";

function Hero() {
  const budget = useBudget();
  if (budget.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-s3">
        <p>Couldn't load your budget. {budget.error.message}</p>
        <button type="button" className="min-h-11 rounded-md border border-border px-s4" onClick={() => void budget.refetch()}>
          Try again
        </button>
      </div>
    );
  }
  if (!budget.isSuccess) return <p>Loading your budget…</p>;

  const { health, remainingToday, currency, daysRemaining, poolRemaining } = budget.data;
  if (health === "unconfigured") return <p className="text-h2 font-bold">Finish setup</p>;
  return (
    <>
      <p data-testid="hero-remaining" className="text-h1 font-bold">
        {remainingToday < 0
          ? `${formatMoney(-remainingToday, currency)} over today`
          : `You can spend ${formatMoney(remainingToday, currency)} more today`}
      </p>
      <p className="text-textMuted">
        {formatMoney(poolRemaining, currency)} pocket money, {daysRemaining} {daysRemaining === 1 ? "day" : "days"} left
      </p>
    </>
  );
}

export function Dashboard() {
  const client = useApiClient();
  const [error, setError] = useState<string | null>(null);
  const onSignOut = () => {
    setError(null);
    signOut(client).catch((e: unknown) => setError(e instanceof Error ? e.message : "Couldn't sign out"));
  };
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-s5 p-s5">
      <header className="flex items-center justify-between">
        <h1 className="text-h3 font-bold">FinanceTask</h1>
        <button type="button" onClick={onSignOut} className="min-h-11 rounded-md border border-border px-s4">
          Sign out
        </button>
      </header>
      {error && <p role="alert" className="text-danger">{error}</p>}
      <section className="flex flex-col gap-s2 rounded-lg bg-surface1 p-s5">
        <Hero />
      </section>
    </main>
  );
}
