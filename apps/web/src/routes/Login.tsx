import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, requestPasswordReset, resendConfirmation, signIn, signUp, useApiClient } from "@financetask/api";
import { errorText } from "@financetask/core";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useTitle } from "../lib/useTitle";
import { keepSignedIn } from "../lib/keepSignedIn";
import { goodPassword, PASSWORD_HINT } from "@financetask/core";
import { EntryCard, EntryFrame, LegalLinks } from "../ui/EntryFrame";
import { Icon } from "../ui/Icon";
import { NewPassword } from "../ui/NewPassword";
import { Showcase } from "../ui/Showcase";

/** "again" is a link from an email that no longer works; which email it was is `Sent["kind"]`. */
type Mode = "signin" | "signup" | "forgot" | "again";
interface Sent { kind: "confirm" | "reset"; email: string }

const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : undefined);
function message(e: unknown): string {
  const code = codeOf(e);
  if (code === "invalid_credentials") return "Wrong email or password.";
  if (code === "email_not_confirmed") return "Confirm your email first: open the link we sent you.";
  if (code === "over_email_send_rate_limit") return "We can't send another email just yet. Wait a minute, then try again.";
  if (code?.startsWith("over_")) return "Too many tries. Signing in is paused for a few minutes.";
  if (code === "user_already_exists" || code === "email_exists") return "This address already has an account. Sign in instead.";
  if (code === "email_address_invalid") return "That email address doesn't look right.";
  if (code === "weak_password") return "That password is too easy to guess. Use at least 10 characters, with letters and numbers.";
  return errorText(e, "Something went wrong. Check your connection and try again.");
}

const here = () => window.location.origin;
const SENT = "financetask.sent";
function readSent(): Sent | null {
  try { const s = JSON.parse(sessionStorage.getItem(SENT) ?? "null") as Sent | null; return s?.email && s.kind ? s : null; } catch { return null; }
}
const LABELS: Record<Mode, [string, string]> = { signin: ["Sign in", "Signing in…"], signup: ["Create account", "Creating…"], forgot: ["Send reset link", "Sending…"], again: ["Send a new link", "Sending…"] };
const Wrong = ({ children }: { children: React.ReactNode }) => <p role="alert" className="flex items-start gap-1.5 text-caption text-danger"><span className="flex-none"><Icon name="warn" size={16} /></span><span className="wrap-anywhere min-w-0">{children}</span></p>;

export function Login({ demo }: { demo: { email?: string; password?: string } }) {
  const client = useApiClient();
  const [params] = useSearchParams();
  const ended = (useLocation().state as { ended?: boolean } | null)?.ended === true;
  const link = params.get("link") === "reset" ? "reset" : params.get("link") ? "confirm" : null;
  // "Create free account" in the demo leads here. The page may already be open by the time the address changes.
  const asked: Mode = link ? "again" : params.get("signup") === "1" ? "signup" : "signin";
  const [mode, setMode] = useState<Mode>(asked);
  const [seen, setSeen] = useState(asked);
  if (seen !== asked) { setSeen(asked); setMode(asked); }
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [keep, setKeep] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; code?: string } | null>(null);
  const [tries, setTries] = useState(0);
  const [sent, setSent] = useState<Sent | null>(() => (link || params.get("demo") ? null : readSent()));
  useTitle(mode === "signup" ? "Create account" : "Sign in");
  // A reload on "Check your inbox" keeps it, in this tab only.
  useEffect(() => { try { if (sent) sessionStorage.setItem(SENT, JSON.stringify(sent)); else sessionStorage.removeItem(SENT); } catch { /* it lasts as long as the page */ } }, [sent]);
  // Signed in, here or in another tab: it is of no use any more. A reload doesn't come through here.
  useEffect(() => () => { try { sessionStorage.removeItem(SENT); } catch { /* nothing was kept */ } }, []);
  const autoStarted = useRef(false);

  const run = useCallback(async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      if (codeOf(e) === "invalid_credentials") setTries((n) => n + 1);
      setError({ text: message(e), code: codeOf(e) });
    } finally {
      setBusy(false);
    }
  }, []);

  // After a sign-in the auth listener in App redirects, so there is nothing more to do here.
  const tryDemo = useCallback(() => {
    const { email: e, password: p } = demo;
    if (!e || !p) return setError({ text: "The demo isn't available right now." });
    keepSignedIn(true);
    void run(() => signIn(client, e, p));
  }, [client, demo, run]);

  const wantsDemo = params.get("demo") === "1";
  useEffect(() => {
    if (!wantsDemo || autoStarted.current) return;
    autoStarted.current = true;
    tryDemo();
  }, [wantsDemo, tryDemo]);

  const go = (m: Mode) => { setMode(m); setError(null); setSent(null); };
  const send = ({ kind, email: to }: Sent) => (kind === "reset" ? requestPasswordReset(client, to, `${here()}/reset-password`) : resendConfirmation(client, to, here()));
  const sendTo = (s: Sent) => run(async () => { await send(s); setSent(s); });

  const onSubmit = (ev: FormEvent) => {
    ev.preventDefault();
    const to = email.trim();
    if (mode === "forgot") return void sendTo({ kind: "reset", email: to });
    if (mode === "again") return void sendTo({ kind: link ?? "confirm", email: to });
    if (mode === "signup" && !goodPassword(password, to)) return setError({ text: `${PASSWORD_HINT}.` });
    void run(async () => {
      keepSignedIn(mode === "signup" || keep);
      if (mode === "signin") return signIn(client, to, password);
      if (!(await signUp(client, to, password, here()))) setSent({ kind: "confirm", email: to });
    });
  };

  const tabs = mode === "signin" || mode === "signup";
  return (
    <EntryFrame action={<Link to="/#how" className="btn btn-text">How it works</Link>}>
      <main className="grid grid-cols-1 items-center gap-8 lg:flex-1 lg:grid-cols-[minmax(0,628px)_minmax(0,1fr)] lg:gap-14">
        <section className="flex min-w-0 flex-col gap-4 lg:gap-5">
          <div className="hidden lg:block"><Showcase /></div>
          <h1 className="max-w-[520px] font-display text-[32px] font-bold leading-[1.08] tracking-tight lg:text-[44px]">{mode === "signup" ? "Pour your first month." : "Your glass is where you left it."}</h1>
          <p className="max-w-[440px] leading-relaxed text-text2">{mode === "signup" ? "An email and a password. That's all." : "Sign in with email."} Want to look first? The demo account has Aarav's month filled in.</p>
          <button type="button" className="btn btn-text self-start px-0!" disabled={busy} onClick={tryDemo}>Try the demo, no account →</button>
        </section>

        {sent ? <Inbox key={`${sent.kind} ${sent.email}`} sent={sent} onResend={() => send(sent)} onChange={() => { setSent(null); setError(null); setMode(sent.kind === "reset" ? "forgot" : mode === "again" ? "again" : "signup"); }} onSignIn={() => go("signin")} /> : (
          <section className="glass-overlay flex min-w-0 flex-col gap-4 p-5 sm:p-7" style={{ borderRadius: 28 }} aria-label="Account">
            {ended && mode === "signin" && <p role="status" className="rounded-xl border border-warning/40 bg-warning/15 px-3.5 py-3 text-small">You've been signed out. Sign in again to carry on where you were. Anything that wasn't saved yet is gone.</p>}
            {tabs ? (
              <fieldset className="seg glass" style={{ borderRadius: 999 }}>
                <legend className="sr-only">Sign in or create an account</legend>
                {([["signin", "Sign in"], ["signup", "Create account"]] as const).map(([m, label]) => (
                  <label key={m}><input type="radio" name="mode" className="sr-only" checked={mode === m} onChange={() => go(m)} />{label}</label>
                ))}
              </fieldset>
            ) : (
              <div className="flex flex-col gap-1.5">
                <h2 className="font-display text-h2 font-semibold">{mode === "again" ? "This link no longer works" : "Reset your password"}</h2>
                <p className="text-text2">{mode === "forgot" ? "We'll email you a link to choose a new one." : `Links work once, and only for a short time. ${link === "reset" ? "Ask for a new one here." : "If you already confirmed your address, just sign in. Otherwise, ask for a new one."}`}</p>
              </div>
            )}
            <form onSubmit={onSubmit} className="flex flex-col gap-4">
              <label className="label">Email<input className="field" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
              {mode === "signin" && (
                <div className="label">
                  <span className="flex min-h-6 items-center justify-between"><label htmlFor="password">Password</label><button type="button" className="link min-h-8 no-underline!" onClick={() => go("forgot")}>Forgot password?</button></span>
                  <span className="flex gap-2"><input id="password" className="field min-w-0 flex-1" type={show ? "text" : "password"} autoComplete="current-password" required value={password} aria-invalid={error?.code === "invalid_credentials"} onChange={(e) => setPassword(e.target.value)} />
                    <button type="button" className="btn btn-outline min-h-[52px]!" aria-pressed={show} aria-label="Show password" onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button></span>
                </div>
              )}
              {mode === "signup" && <NewPassword label="Password" value={password} email={email} onChange={setPassword} />}
              {error && <Wrong>{error.text}{" "}
                {error.code === "email_not_confirmed" && <button type="button" className="link text-caption!" disabled={busy} onClick={() => void sendTo({ kind: "confirm", email: email.trim() })}>Send it again</button>}
                {error.code === "invalid_credentials" && tries > 2 && <>Forgotten it? <button type="button" className="link text-caption!" onClick={() => go("forgot")}>Reset your password</button></>}
              </Wrong>}
              {mode === "signin" && <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-small"><input type="checkbox" className="size-[22px] flex-none accent-(--color-primary)" checked={keep} onChange={(e) => setKeep(e.target.checked)} /><span>Keep me signed in on this computer{!keep && <span className="block text-caption text-text2">You'll be signed out when you close the browser.</span>}</span></label>}
              {mode === "signup" && <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-small"><input type="checkbox" required className="size-[22px] flex-none accent-(--color-primary)" /><span>I agree to the <LegalLinks /></span></label>}
              <button type="submit" className="btn" disabled={busy}>{LABELS[mode][busy ? 1 : 0]}</button>
            </form>
            {!tabs && <button type="button" className="btn btn-text self-start" onClick={() => go("signin")}>Back to sign in</button>}
          </section>
        )}
      </main>
    </EntryFrame>
  );
}

const WAIT = 60; // seconds; the server refuses a second email sooner than that

function Inbox({ sent, onResend, onChange, onSignIn }: { sent: Sent; onResend: () => Promise<void>; onChange: () => void; onSignIn: () => void }) {
  const [left, setLeft] = useState(WAIT);
  const [state, setState] = useState<{ busy?: boolean; again?: boolean; error?: string }>({});
  const waiting = left > 0;
  useEffect(() => {
    if (!waiting) return;
    const until = Date.now() + WAIT * 1000;
    const t = setInterval(() => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000))), 500);
    return () => clearInterval(t);
  }, [waiting]);
  const resend = async () => {
    setState({ busy: true });
    try { await onResend(); setState({ again: true }); setLeft(WAIT); } catch (e) { setState({ error: message(e) }); }
  };
  const reset = sent.kind === "reset";
  return (
    <EntryCard h="h2" icon={state.again ? "check" : "sms"} tone={state.again ? "var(--color-success)" : undefined} title={state.again ? "Sent again" : "Check your inbox"}>
      <p role="status" className="wrap-anywhere text-text2">{state.again ? <>A new link is on its way to <b className="text-text">{sent.email}</b>. Use the newest one.</> : reset
        ? <>If <b className="text-text">{sent.email}</b> has an account, a link to choose a new password is on its way.</>
        : <>We sent a link to <b className="text-text">{sent.email}</b>. Open it on this device to finish creating your account.</>} It can take a minute to arrive.</p>
      {state.error && <Wrong>{state.error}</Wrong>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-outline" disabled={waiting || state.busy} onClick={() => void resend()}>{state.busy ? "Sending…" : waiting ? <>Send again in <span className="num">0:{String(Math.min(left, 59)).padStart(2, "0")}</span></> : "Send it again"}</button>
        <button type="button" className="btn btn-text" onClick={onChange}>Wrong address? Change it</button>
      </div>
      <p className="text-caption text-text2">Not there? Look in Spam or Promotions.{!reset && " If this address already has an account, no email comes: sign in instead."}</p>
      <button type="button" className="btn btn-text px-0!" onClick={onSignIn}>Back to sign in</button>
    </EntryCard>
  );
}
