import { useState, type FormEvent } from "react";
import { updatePassword, useApiClient } from "@financetask/api";
import { useNavigate } from "react-router-dom";
import { errorText } from "@financetask/core";
import { Aurora } from "../ui/Shell";
import { goodPassword, PASSWORD_HINT } from "./Login";

/** Reached from the emailed link, which signs the user in. */
export function ResetPassword() {
  const client = useApiClient();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!goodPassword(password)) return setError(`${PASSWORD_HINT}.`);
    if (password !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    setError(null);
    try {
      await updatePassword(client, password);
      navigate("/", { replace: true });
    } catch (err) {
      setError(errorText(err, "Couldn't change the password. Try again."));
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center p-4">
      <Aurora />
      <form onSubmit={onSubmit} className="glass-raised flex flex-col gap-4 p-7">
        <h1 className="font-display text-h2 font-semibold">Choose a new password</h1>
        <label className="label">New password<input className="field" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} /><span className="text-caption text-muted">{PASSWORD_HINT}</span></label>
        <label className="label">Repeat it<input className="field" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
        <button type="submit" className="btn" disabled={busy}>{busy ? "Saving…" : "Save password"}</button>
      </form>
    </main>
  );
}
