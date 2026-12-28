import { deleteAccount, signOut, useApiClient, type Profile } from "@financetask/api";
import { errorText, EVERYTHING } from "@financetask/core";
import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { accountGone, markAccountGone } from "../../lib/accountGone";
import { exportFiles } from "../../lib/exporting";
import { EntryCard, EntryFrame } from "../../ui/EntryFrame";
import { Failure, Head, panel, Saved, toned } from "./parts";

const WORD = "DELETE";

/** Three steps: what goes, the typed word, and one last question. */
export function DeleteAccount({ p }: { p: Profile }) {
  const client = useApiClient();
  const navigate = useNavigate();
  const id = useId();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [word, setWord] = useState("");
  const [password, setPassword] = useState("");
  const [at, setAt] = useState<"export" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const opened = useRef(false);
  // Each step replaces the last one, so the reader is taken to it.
  useEffect(() => { if (opened.current) heading.current?.focus(); opened.current = true; }, [step]);

  if (p.isDemo) return (
    <>
      <Head title="Delete account" />
      <div className={panel} style={toned("warn")}>
        <b className="text-small font-semibold">Deleting is off in the demo</b>
        <p className="text-small text-text2">The demo account is shared by everyone trying FinanceTask, so it can't be deleted. An account of your own is fully yours, including deleting it.</p>
      </div>
      <Link className="btn btn-outline self-start" to="/settings/data">Back to Data</Link>
    </>
  );

  const cancel = () => void navigate("/settings/data");
  const go = (n: 1 | 2 | 3) => { setError(null); setStep(n); };
  const exportAll = async () => {
    setAt("export"); setError(null); setSaved(null);
    try {
      const files = await exportFiles(client, EVERYTHING, p.timezone);
      setSaved(files.length ? "Downloaded" : "There is nothing to download");
    } catch (e) { setError(`Nothing was downloaded. ${errorText(e, "Try again.")}`); } finally { setAt(null); }
  };
  const remove = async () => {
    setAt("delete"); setError(null);
    try { markAccountGone(await deleteAccount(client, password)); } catch (e) {
      setAt(null);
      // Only an answer from the server proves that nothing happened.
      const { status, code } = e as { status?: number; code?: string };
      return setError(code === "invalid_credentials" ? "That password is wrong. Nothing was removed." : code === "not_started" || Number(status) >= 400 ? "Nothing was removed and you're still signed in. Try again in a few minutes." : `We couldn't tell whether it worked. ${errorText(e, "Check your connection.")} Reload the page: if you can still see your money, nothing was removed.`);
    }
    // The account is gone, so this only clears what the browser kept.
    try { await signOut(client); } catch { location.reload(); }
  };

  return (
    <>
      <Head title="Delete account"><span className="text-caption text-text2">Step {step} of 3</span></Head>
      {step === 1 && (
        <>
          <div className={panel} style={toned("bad")}>
            <h3 ref={heading} tabIndex={-1} className="text-small font-semibold outline-none">What gets deleted</h3>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-small">
              <li>Your budget, salary, fixed costs and bills</li>
              <li>All transactions, with their receipts, and your categories</li>
              <li>Your tasks and notes</li>
              <li>Your profile photo, and your sign-in on every device</li>
            </ul>
            <p className="text-small text-text2">It is removed at once and can't be brought back. Our database provider's own backups can hold a copy for a while longer. Bank messages stay in your phone's Messages app.</p>
          </div>
          <div className={`${panel} border-border`}>
            <b className="text-small font-semibold">Download your data first</b>
            <p className="text-small text-text2">Everything you typed, as CSV files: transactions, tasks, notes, categories, repeats, budget, report notes and UPI names. Receipt pictures aren't in them: open the ones you want to keep and download them first.</p>
            <button type="button" className="btn btn-outline min-h-11! self-start" disabled={at !== null} onClick={() => void exportAll()}>{at === "export" ? "Downloading…" : "Download everything"}</button>
            <Saved show={saved !== null}>{saved ?? ""}</Saved>
          </div>
          <Failure>{error}</Failure>
          <div className="flex flex-wrap gap-2"><button type="button" className="btn" disabled={at !== null} onClick={() => go(2)}>Continue</button><button type="button" className="btn btn-text" onClick={cancel}>Cancel</button></div>
        </>
      )}
      {step === 2 && (
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (word === WORD) go(3); }}>
          <h3 ref={heading} tabIndex={-1} className="font-semibold outline-none">Type DELETE to confirm</h3>
          <input className="field max-w-60" aria-label="Type DELETE to confirm" aria-describedby={`${id}-word`} autoComplete="off" autoCapitalize="characters" spellCheck={false} value={word} onChange={(e) => setWord(e.target.value)} />
          <p id={`${id}-word`} role="status" className="text-caption text-text2">{word === WORD ? "✓ Matches" : "Continue stays off until you type DELETE exactly."}</p>
          <div className="flex flex-wrap gap-2"><button type="submit" className="btn" disabled={word !== WORD}>Continue</button><button type="button" className="btn btn-text" onClick={cancel}>Cancel</button></div>
        </form>
      )}
      {step === 3 && (
        <form className={panel} style={toned("bad")} onSubmit={(e) => { e.preventDefault(); void remove(); }}>
          <h3 ref={heading} tabIndex={-1} className="font-semibold outline-none">Delete your account now?</h3>
          <p className="text-small text-text2">This is {p.email ? <b className="wrap-anywhere text-text">{p.email}</b> : "your account"}. It can't be undone, and we can't restore anything later.</p>
          <label className="label max-w-80">Your password<input type="password" className="field" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          {error && <div role="alert" className="text-small text-danger"><b className="block font-semibold">Couldn't delete your account</b>{error}</div>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn min-h-11! bg-danger! text-bg!" disabled={at !== null || !password}>{at === "delete" ? "Deleting…" : "Delete my account"}</button>
            <button type="button" className="btn btn-outline min-h-11!" disabled={at !== null} onClick={cancel}>Keep my account</button>
          </div>
        </form>
      )}
    </>
  );
}

/** Where the page lands once the account is gone. */
export function AccountDeleted() {
  return (
    <EntryFrame>
      <main className="mx-auto flex w-full max-w-[460px] flex-1 items-center">
        <EntryCard icon="check" title="Your account is deleted">
          <p className="text-text2">Your money, tasks and notes are gone, and this browser is signed out. Other devices lose access within an hour.</p>
          {accountGone()?.clean === false && <p className="text-small text-text2">Some receipt pictures couldn't be removed just now. No one can open them without your account.</p>}
          <Link to="/" className="btn self-start">Back to the start page</Link>
        </EntryCard>
      </main>
    </EntryFrame>
  );
}
