import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

const KEY = "financetask.lock";
/** Going to another app for less than this doesn't lock. */
const AWAY = 60_000;

let on: boolean | null = null; // not read yet
const listeners = new Set<(v: boolean) => void>();
const tell = (v: boolean) => { on = v; listeners.forEach((l) => l(v)); };

/** Whether the lock is switched on; null until that is known. */
export function useLockOn(): boolean | null {
  const [value, setValue] = useState(on);
  useEffect(() => {
    listeners.add(setValue);
    // If it can't be read, stay on the safe side.
    if (on === null) SecureStore.getItemAsync(KEY).then((v) => tell(v === "1"), () => tell(true));
    return () => { listeners.delete(setValue); };
  }, []);
  return value;
}

/** Asks for the fingerprint, face or the phone's own PIN. */
export async function unlock(): Promise<boolean> {
  return (await LocalAuthentication.authenticateAsync({ promptMessage: "Unlock FinanceTask" })).success;
}

/** Switching either way asks first. Says what went wrong, or null. */
export async function setLock(next: boolean): Promise<string | null> {
  if (next && (await LocalAuthentication.getEnrolledLevelAsync()) === LocalAuthentication.SecurityLevel.NONE) return "Set up a screen lock or fingerprint in the phone's settings first.";
  if (!(await unlock())) return "It wasn't you, or it was cancelled. Nothing changed.";
  await SecureStore.setItemAsync(KEY, next ? "1" : "0");
  tell(next);
  return null;
}

/** The lock belongs to the person who signed in, so signing out takes it off. */
export async function forgetLock(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY);
  tell(false);
}

/** Locked from the start, and again after more than a minute away. */
export function useLocked(): { locked: boolean; open: () => void } {
  const enabled = useLockOn();
  const [locked, setLocked] = useState(true);
  useEffect(() => {
    let left: number | null = null;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") left ??= Date.now();
      else if (state === "active") { if (left !== null && (Date.now() - left > AWAY || Date.now() < left)) setLocked(true); /* or the clock was set back */ left = null; }
    });
    return () => sub.remove();
  }, []);
  // Switched on while in use: it starts with the next absence.
  const [was, setWas] = useState(enabled);
  if (was !== enabled) { setWas(enabled); if (enabled === false || was === false) setLocked(false); }
  return { locked: enabled !== false && locked, open: () => setLocked(false) };
}
