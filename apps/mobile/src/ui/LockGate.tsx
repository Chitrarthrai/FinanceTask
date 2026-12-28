import { signOut, useApiClient } from "@financetask/api";
import { errorText } from "@financetask/core";
import { allowScreenCaptureAsync, preventScreenCaptureAsync } from "expo-screen-capture";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, BackHandler, Modal, View } from "react-native";
import { forgetLock, unlock, useLocked, useLockOn } from "../lib/lock";
import { Button, T } from "./kit";

/** Whether the lock is showing. A form is a window of its own and would open on top of it, so nothing may open one meanwhile. */
const Behind = createContext(false);
export const useBehindLock = () => useContext(Behind);

/** Shows nothing of the account until it is unlocked. What was open before stays as it was, behind the lock. */
export function LockGate({ children }: { children: ReactNode }) {
  const on = useLockOn();
  const { locked, open } = useLocked();
  const opened = useRef(false);
  const [seen, setSeen] = useState(false);
  useEffect(() => { if (on !== null && !locked && !opened.current) { opened.current = true; setSeen(true); } }, [on, locked]);
  // With the lock on, the app switcher shows an empty page, and screenshots are blocked with it.
  useEffect(() => { if (on !== null) void (on ? preventScreenCaptureAsync("lock") : allowScreenCaptureAsync("lock")).catch(() => undefined); }, [on]);
  if (on === null) return <ActivityIndicator className="flex-1" accessibilityLabel="Loading" />;
  return <><Behind.Provider value={locked}>{(seen || !locked) && children}</Behind.Provider>{locked && <Locked onOpen={open} />}</>;
}

function Locked({ onOpen }: { onOpen: () => void }) {
  const client = useApiClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ask = useCallback(async () => {
    setBusy(true); setError(null);
    try { if (await unlock()) return onOpen(); setError("Not unlocked. Try again."); } catch (e) { setError(errorText(e, "Couldn't ask the phone to unlock.")); }
    setBusy(false);
  }, [onOpen]);
  const asked = useRef(false);
  useEffect(() => { if (!asked.current) { asked.current = true; void ask(); } }, [ask]);
  const leave = async () => {
    setError(null);
    try { await signOut(client); await forgetLock(); } catch (e) { setError(errorText(e, "Couldn't sign out")); }
  };
  // A window of its own, so it also covers a form that was open.
  return (
    <Modal animationType="none" onRequestClose={() => BackHandler.exitApp()}>
      <View accessibilityViewIsModal className="flex-1 items-center justify-center gap-s4 bg-bg p-s5">
        <T font="display" accessibilityRole="header" className="text-h2 text-text">FinanceTask is locked</T>
        <T className="text-center text-text2">Use your fingerprint, face or the phone's PIN.</T>
        {error && <T accessibilityRole="alert" className="text-center text-small text-danger">{error}</T>}
        <Button label={busy ? "Waiting…" : "Unlock"} busy={busy} disabled={busy} onPress={() => void ask()} />
        <Button kind="text" label="Sign out" disabled={busy} onPress={() => void leave()} />
      </View>
    </Modal>
  );
}
