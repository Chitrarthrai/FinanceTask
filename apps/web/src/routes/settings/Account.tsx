import { useRef, useState, type FormEvent } from "react";
import { changePassword, signOut, signOutEverywhere, useApiClient, useSaveProfile, type Profile, type ExportTable } from "@financetask/api";
import { errorText, EVERYTHING } from "@financetask/core";
import { Link } from "react-router-dom";
import { exportFiles } from "../../lib/exporting";
import { deviceName } from "../../lib/device";
import { startPush } from "../../lib/push";
import { useLeaveWarning } from "../../lib/useLeaveWarning";
import { goodPassword, PASSWORD_HINT } from "@financetask/core";
import { Icon } from "../../ui/Icon";
import { NewPassword } from "../../ui/NewPassword";
import { PhotoEditor, Photo } from "./Photo";
import { Failure, Head, panel, Saved, toned } from "./parts";

export function ProfileSection({ p }: { p: Profile }) {
  const save = useSaveProfile();
  const [name, setName] = useState<string | null>(null); // null: not editing
  const edit = useRef<HTMLButtonElement>(null);
  const shown = p.fullName?.trim() || p.email || "You";
  useLeaveWarning(name !== null && name.trim() !== (p.fullName ?? ""));
  const close = () => { setName(null); setTimeout(() => edit.current?.focus()); };
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (name === null || save.isPending) return;
    if (name.trim() === (p.fullName ?? "")) return close();
    try {
      await save.mutateAsync({ fullName: name });
      close();
    } catch { /* shown below; the typed name stays */ }
  };
  return (
    <>
      <Head title="Profile" />
      <div className="flex items-center gap-3.5">
        <Photo path={p.avatarPath} letter={shown[0].toUpperCase()} />
        <div className="min-w-0"><b className="block truncate font-semibold">{shown}</b><span className="block truncate text-[13px] text-text2">{p.email}</span></div>
      </div>
      <PhotoEditor p={p} />
      <div className="flex flex-col gap-1.5 border-t border-border pt-3">
        {name === null ? (
          <div className="flex min-h-11 items-center gap-2">
            <span className="flex min-w-0 flex-1 flex-col"><span className="text-caption text-text2">Name</span><b className="truncate font-semibold">{p.fullName?.trim() || "Not set"}</b></span>
            <Saved show={save.isSuccess} />
            <button ref={edit} type="button" className="btn btn-text" aria-label="Edit name" onClick={() => { save.reset(); setName(p.fullName ?? ""); }}>Edit</button>
          </div>
        ) : (
          <form onSubmit={(e) => void onSubmit(e)} onKeyDown={(e) => { if (e.key === "Escape") close(); }} className="flex flex-col gap-1.5">
            <div className="flex flex-wrap gap-2">
              <input autoFocus className="field min-w-40 flex-1" aria-label="Name" maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
              <button type="submit" className="btn min-h-[52px]!" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</button>
              <button type="button" className="btn btn-text" onClick={close}>Cancel</button>
            </div>
            <span className="text-caption text-text2">↵ saves · Esc cancels</span>
            <Failure>{save.error && `Not saved. ${errorText(save.error, "Try again.")}`}</Failure>
          </form>
        )}
      </div>
    </>
  );
}

/** One thing at a time: busy while it runs, then done or a reason it failed. */
function useAction() {
  const [at, setAt] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (name: string, action: () => Promise<void>, fallback: string) => {
    setAt(name); setError(null); setDone(null);
    try { await action(); setDone(name); } catch (e) { setError(errorText(e, fallback)); } finally { setAt(null); }
  };
  return { at, done, error, setError, run };
}

export function PasswordSection({ p }: { p: Profile }) {
  const client = useApiClient();
  const { at, done, error, setError, run } = useAction();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!goodPassword(next, p.email)) return setError(`${PASSWORD_HINT}.`);
    void run("password", async () => { await changePassword(client, current, next); void startPush(client); setCurrent(""); setNext(""); }, "Couldn't change the password");
  };
  return (
    <>
      <Head title="Password" />
      <form onSubmit={onSubmit} className="flex flex-col gap-3.5">
        <label className="label">Current password<input className="field" type="password" autoComplete="current-password" required disabled={p.isDemo} value={current} onChange={(e) => setCurrent(e.target.value)} /></label>
        <NewPassword value={next} email={p.email} disabled={p.isDemo} onChange={setNext} />
        <Failure>{error}</Failure>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <button type="submit" className="btn" disabled={p.isDemo || at !== null}>{at ? "Changing…" : "Change password"}</button>
          <span className="text-caption text-text2">{p.isDemo ? "Off in the demo: there's no real account to protect." : "This also signs out your other devices."}</span>
        </div>
        <Saved show={done !== null}>Password changed</Saved>
      </form>
      <Link className="link inline-flex min-h-11 items-center self-start" to="/settings/devices">Signed-in devices →</Link>
    </>
  );
}

export function DevicesSection({ demo }: { demo: boolean }) {
  const client = useApiClient();
  const { at, error, run } = useAction();
  return (
    <>
      <Head title="Signed in" />
      <div className="flex flex-wrap items-center gap-3 rounded-[18px] border border-borderStrong px-3.5 py-3">
        <Icon name="screen" />
        <span className="flex min-w-[150px] flex-1 flex-col"><b className="text-small font-semibold">{deviceName()}</b><span className="text-caption text-text2">This device · now</span></span>
        <button type="button" className="btn btn-outline min-h-11!" disabled={at !== null} onClick={() => void run("here", () => signOut(client), "Couldn't sign out")}>{at === "here" ? "Signing out…" : "Sign out"}</button>
      </div>
      <p className="text-caption text-text2">{demo ? "This only signs you out. Other visitors keep using the demo." : "Routine. You'll stay signed in everywhere else."} This browser keeps a copy of this month's money, so you can still see it without internet. Signing out here removes it.</p>
      {!demo && (
        <div className={`${panel} mt-1.5`} style={toned("bad")}>
          <b className="text-small font-semibold">Something feels wrong?</b>
          <p className="text-small text-text2">Sign out everywhere ends every session, including this one. A device that's open right now can take up to an hour to lose access. Reminders already planned on a phone stay until the app is opened there. If you think someone else got in, change your password next.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn min-h-11! bg-danger! text-bg!" disabled={at !== null} onClick={() => void run("all", () => signOutEverywhere(client), "Couldn't sign out")}>{at === "all" ? "Signing out…" : "Sign out everywhere"}</button>
            <Link className="btn btn-text" to="/settings/security">Change password</Link>
          </div>
        </div>
      )}
      <Failure>{error}</Failure>
    </>
  );
}

const EXPORTS: { name: string; tables: readonly ExportTable[] }[] = [{ name: "All transactions · CSV", tables: ["transactions"] }, { name: "Everything · CSV files", tables: EVERYTHING }];

export function DataSection({ demo, timeZone }: { demo: boolean; timeZone: string }) {
  const client = useApiClient();
  const { at, error, run } = useAction();
  const [result, setResult] = useState<string | null>(null);
  const save = (name: string, tables: readonly ExportTable[]) => {
    setResult(null);
    void run(name, async () => {
      const files = await exportFiles(client, tables, timeZone);
      setResult(files.length ? `Downloaded ${files.join(", ")}` : "Nothing to export yet");
    }, "Couldn't export");
  };
  return (
    <>
      <Head title="Your data" />
      <div className={`${panel} border-border`}>
        <b className="text-small font-semibold">Export</b>
        <p className="text-small text-text2">{demo ? "Off in the demo. Create an account to export your own data." : "Files you can open in any spreadsheet. “Everything” is one file each for transactions, tasks, notes, categories, repeats, budget, report notes and UPI names. Pictures of receipts aren't in it."}</p>
        <div className="flex flex-wrap gap-2">
          {EXPORTS.map((x) => <button key={x.name} type="button" className="btn btn-outline min-h-11!" disabled={demo || at !== null} onClick={() => save(x.name, x.tables)}>{at === x.name ? "Exporting…" : x.name}</button>)}
        </div>
        <Failure>{error}</Failure>
        <Saved show={result !== null}>{result ?? ""}</Saved>
      </div>
      <div className={panel} style={toned("bad")}>
        <b className="text-small font-semibold">Delete account</b>
        <p className="text-small text-text2">Removes your account and everything in it, for good.</p>
        <Link className="btn btn-danger self-start" to="/settings/delete">Delete account…</Link>
      </div>
    </>
  );
}
