import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { signIn, useApiClient } from "@financetask/api";
import { useSearchParams } from "react-router-dom";

const field = "rounded-md border border-border bg-surface1 px-s3 py-s2 text-text";

export function Login({ demo }: { demo: { email?: string; password?: string } }) {
  const client = useApiClient();
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoStarted = useRef(false);

  // On success the auth listener in App redirects, so there is nothing to do here.
  const submit = useCallback(
    async (e: string, p: string) => {
      setBusy(true);
      setError(null);
      try {
        await signIn(client, e, p);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Couldn't sign in");
      } finally {
        setBusy(false);
      }
    },
    [client],
  );

  const tryDemo = useCallback(() => {
    if (!demo.email || !demo.password) setError("The demo isn't available right now");
    else void submit(demo.email, demo.password);
  }, [demo.email, demo.password, submit]);

  const wantsDemo = params.get("demo") === "1";
  useEffect(() => {
    if (!wantsDemo || autoStarted.current) return;
    autoStarted.current = true;
    tryDemo();
  }, [wantsDemo, tryDemo]);

  const onSubmit = (ev: FormEvent) => {
    ev.preventDefault();
    void submit(email, password);
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-s5 p-s5">
      <h1 className="text-h1 font-bold">FinanceTask</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-s4">
        <label className="flex flex-col gap-s1 text-small">
          Email
          <input className={field} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="flex flex-col gap-s1 text-small">
          Password
          <input className={field} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p role="alert" className="text-small text-danger">{error}</p>}
        <button type="submit" disabled={busy} className="min-h-11 rounded-md bg-primary text-onPrimary disabled:opacity-60">
          {busy ? "Signing in…" : "Sign in"}
        </button>
        <button type="button" disabled={busy} onClick={tryDemo} className="min-h-11 rounded-md border border-border disabled:opacity-60">
          Try the demo
        </button>
      </form>
    </main>
  );
}
