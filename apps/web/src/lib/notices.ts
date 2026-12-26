/** Messages from the browser itself, for when FinanceTask is open but not in view. */
export type Permission = NotificationPermission | "unsupported";
export const permission = (): Permission => (typeof Notification === "undefined" ? "unsupported" : Notification.permission);

export async function askPermission(): Promise<Permission> {
  if (permission() !== "default") return permission();
  try { return await Notification.requestPermission(); } catch { return permission(); }
}

/** The same tag twice shows one message, so two open tabs don't say it twice. */
export async function notice(title: string, body: string, tag: string): Promise<void> {
  if (permission() !== "granted") return;
  try {
    // Android only accepts it from the service worker.
    const worker = await navigator.serviceWorker?.getRegistration();
    if (worker) await worker.showNotification(title, { body, tag });
    else { const n = new Notification(title, { body, tag }); n.onclick = () => { window.focus(); n.close(); }; }
  } catch { /* the bell has it */ }
}
