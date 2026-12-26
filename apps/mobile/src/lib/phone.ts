import { requireOptionalNativeModule } from "expo";

interface PhoneModule { takeSharedText(): string | null; setWidgets(data: string | null): void; addListener(event: "onSharedText", run: () => void): { remove(): void } }
/** The app's own Android code. Missing in the tests and in a build made before it existed. */
const phone = requireOptionalNativeModule<PhoneModule>("Phone");

let last: string | null | undefined;
export function setWidgets(data: object | null): void {
  const text = data && JSON.stringify(data);
  if (text === last) return;
  last = text;
  try { phone?.setWidgets(text); } catch { last = undefined; /* a widget that is a little old is no reason to stop the app */ }
}
export const takeSharedText = (): string | null => phone?.takeSharedText() ?? null;
export const onSharedText = (run: () => void): (() => void) => { const sub = phone?.addListener("onSharedText", run); return () => sub?.remove(); };
