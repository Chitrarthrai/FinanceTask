import { useState, type FormEvent } from "react";
import { signOut, updatePassword, useApiClient, useProfile } from "@financetask/api";
import { useNavigate } from "react-router-dom";
import { errorText } from "@financetask/core";
import { linkRefused } from "../lib/ownLink";
import { startPush } from "../lib/push";
import { useTitle } from "../lib/useTitle";
import { Aurora } from "../ui/Shell";
import { goodPassword, PASSWORD_HINT } from "@financetask/core";
import { NewPassword } from "../ui/NewPassword";

/** Reached from the emailed link, which signs the user in. */
export function ResetPassword() {
  const client = useApiClient();
  const navigate = useNavigate();
  const [done, setDone] = useState(false);
  useTitle("New password");
  const email = useProfile().data?.email;
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [other] = useState(linkRefused);
  const signOutFirst = async () => {
    const link = location.href;
    setBusy(true);
    try { await signOut(client); } catch (err) { setError(errorText(err, "Couldn't sign out. Try again.")); return setBusy(false); }
    history.replaceState(null, "", link);
    location.reload(); // now the link signs in
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!goodPassword(password, email)) return setError(`${PASSWORD_HINT}.`);
    if (password !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    setError(null);
    try {
      await updatePassword(client, password);
      void startPush(client);
      setDone(true);
    } catch (err) {
      setError(errorText(err, "Couldn't change the password. Try again."));
      setBusy(false);
    }
  };

  // Without this, the form below would change the password of whoever is signed in here.
  if (other) return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center p-4">
      <Aurora />
      <section className="glass-raised flex flex-col gap-4 p-7">
        <h1 className="font-display text-h2 font-semibold">This link is for another account</h1>
        <p className="wrap-anywhere text-text2">You're signed in here{email ? ` as ${email}` : ""}. Sign out to choose a new password for the account the link belongs to.</p>
        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
        <button type="button" className="btn" disabled={busy} onClick={() => void signOutFirst()}>{busy ? "Signing out…" : "Sign out and continue"}</button>
        <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void navigate("/", { replace: true })}>Stay signed in</button>
      </section>
    </main>
  );
  if (done) return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center p-4">
      <Aurora />
      <section role="status" className="glass-raised flex flex-col gap-4 p-7">
        <h1 className="font-display text-h2 font-semibold">Password changed</h1>
        <p className="text-text2">Use the new one the next time you sign in.</p>
        <button type="button" autoFocus className="btn" onClick={() => void navigate("/", { replace: true })}>Go to Home</button>
      </section>
    </main>
  );
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center p-4">
      <Aurora />
      <form onSubmit={onSubmit} className="glass-raised flex flex-col gap-4 p-7">
        <h1 className="font-display text-h2 font-semibold">Choose a new password</h1>
        <NewPassword value={password} email={email} onChange={setPassword} />
        <label className="label">Repeat it<input className="field" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
        <button type="submit" className="btn" disabled={busy}>{busy ? "Saving…" : "Save password"}</button>
      </form>
    </main>
  );
}
