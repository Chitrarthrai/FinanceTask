import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, requestPasswordReset, signIn, signUp, useApiClient } from "@financetask/api";
import { goodPassword, PASSWORD_HINT } from "../lib/password";
import { useSearchParams } from "react-router-dom";
import { errorText } from "@financetask/core";
import { Brand } from "../ui/Brand";
import { Icon } from "../ui/Icon";
import { Aurora } from "../ui/Shell";
import { Showcase } from "../ui/Showcase";

type Mode = "signin" | "signup" | "forgot";

function message(e: unknown): string {
  const code = e instanceof ApiError ? e.code : undefined;
  if (code === "invalid_credentials") return "Wrong email or password.";
  if (code === "email_not_confirmed") return "Confirm your email first: open the link we sent you.";
  if (code?.startsWith("over_")) return "Too many tries. Wait a minute, then try again.";
  return errorText(e, "Something went wrong. Check your connection and try again.");
}

export function Login({ demo }: { demo: { email?: string; password?: string } }) {
  const client = useApiClient();
  const [params] = useSearchParams();
  // "Create free account" in the demo leads here. The page may already be open by the time the address changes.
  const wantsAccount = params.get("signup") === "1";
  const [mode, setMode] = useState<Mode>(wantsAccount ? "signup" : "signin");
  const [seen, setSeen] = useState(wantsAccount);
  if (seen !== wantsAccount) { setSeen(wantsAccount); if (wantsAccount) setMode("signup"); }
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const autoStarted = useRef(false);

  const run = useCallback(async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }, []);

  // After a sign-in the auth listener in App redirects, so there is nothing more to do here.
  const tryDemo = useCallback(() => {
    const { email: e, password: p } = demo;
    if (!e || !p) setError("The demo isn't available right now.");
    else void run(() => signIn(client, e, p));
  }, [client, demo, run]);

  const wantsDemo = params.get("demo") === "1";
  useEffect(() => {
    if (!wantsDemo || autoStarted.current) return;
    autoStarted.current = true;
    tryDemo();
  }, [wantsDemo, tryDemo]);

  const go = (m: Mode) => {
    setMode(m);
    setError(null);
    setSent(null);
  };

  const onSubmit = (ev: FormEvent) => {
    ev.preventDefault();
    if (mode === "signup" && !goodPassword(password, email)) return setError(`${PASSWORD_HINT}.`);
    void run(async () => {
      if (mode === "signin") return signIn(client, email, password);
      if (mode === "forgot") {
        await requestPasswordReset(client, email, `${window.location.origin}/reset-password`);
        return setSent("If that address has an account, a reset link is on its way.");
      }
      if (!(await signUp(client, email, password, window.location.origin))) {
        setSent("Almost there: open the link we emailed you to confirm your address.");
      }
    });
  };

  const submitLabel = { signin: ["Sign in", "Signing in…"], signup: ["Create account", "Creating…"], forgot: ["Send reset link", "Sending…"] }[mode];
  return (
    <>
      <Aurora />
      <div className="mx-auto flex min-h-dvh max-w-[1208px] flex-col gap-8 px-4 py-7 lg:px-8">
        <header className="flex items-center gap-3"><Brand /><span className="font-display text-h3 font-bold">FinanceTask</span></header>
        <main className="grid flex-1 items-center gap-8 lg:grid-cols-[628px_minmax(0,1fr)] lg:gap-14">
          <section className="flex flex-col gap-5">
            <div className="hidden lg:block"><Showcase /></div>
            <h1 className="max-w-[520px] font-display text-[32px] font-bold leading-[1.08] tracking-tight lg:text-[44px]">{mode === "signup" ? "Pour your first month." : "Your glass is where you left it."}</h1>
            <p className="max-w-[440px] leading-relaxed text-text2">{mode === "signup" ? "An email and a password. That's all." : "Sign in with email."} Want to look first? The demo account has Aarav's month filled in.</p>
            <button type="button" className="btn btn-text self-start px-0!" disabled={busy} onClick={tryDemo}>Try the demo, no account →</button>
          </section>

          <section className="glass-overlay flex flex-col gap-4 p-7" style={{ borderRadius: 28 }} aria-label="Account">
            {mode === "forgot" ? (
              <h2 className="font-display text-h2 font-semibold">Reset your password</h2>
            ) : (
              <fieldset className="seg glass" style={{ borderRadius: 999 }}>
                <legend className="sr-only">Sign in or create an account</legend>
                {([["signin", "Sign in"], ["signup", "Create account"]] as const).map(([m, label]) => (
                  <label key={m}><input type="radio" name="mode" className="sr-only" checked={mode === m} onChange={() => go(m)} />{label}</label>
                ))}
              </fieldset>
            )}
            {sent ? (
              <p role="status" className="text-text2">{sent}</p>
            ) : (
              <form onSubmit={onSubmit} className="flex flex-col gap-4">
                <label className="label">Email<input className="field" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
                {mode !== "forgot" && (
                  <div className="label">
                    <span className="flex min-h-6 items-center justify-between"><label htmlFor="password">Password</label>{mode === "signin" && <button type="button" className="link no-underline!" onClick={() => go("forgot")}>Forgot password?</button>}</span>
                    <input id="password" className="field" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} required value={password} aria-invalid={error !== null} aria-describedby={mode === "signup" ? "password-hint" : undefined} onChange={(e) => setPassword(e.target.value)} />
                    {mode === "signup" && <span id="password-hint" className="text-caption text-muted">{PASSWORD_HINT}</span>}
                  </div>
                )}
                {error && <p role="alert" className="flex items-center gap-1.5 text-caption text-danger"><Icon name="warn" size={16} />{error}</p>}
                <button type="submit" className="btn" disabled={busy}>{submitLabel[busy ? 1 : 0]}</button>
              </form>
            )}
            {mode === "forgot" && <button type="button" className="btn btn-text self-start" onClick={() => go("signin")}>Back to sign in</button>}
          </section>
        </main>
      </div>
    </>
  );
}
