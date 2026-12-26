import { useEffect, useState, type ComponentType } from "react";
import { LoadFailed, LoadingRows } from "../ui/States";
import { useOnline } from "./useOnline";

const all: { path: string; get: () => Promise<unknown> }[] = [];

/** A page whose code comes only when it is needed. `load` is asked again after a failure. */
export function page(path: string, load: () => Promise<ComponentType>): ComponentType {
  let ready: ComponentType | undefined;
  const get = () => load().then((c) => { ready = c; });
  all.push({ path, get });
  return function Page() {
    const [state, setState] = useState<"loading" | "ready" | "failed">(ready ? "ready" : "loading");
    const online = useOnline();
    useEffect(() => {
      if (state !== "loading") return;
      let on = true;
      get().then(() => on && setState("ready"), () => on && setState("failed"));
      return () => { on = false; };
    }, [state]);
    const Ready = ready;
    if (Ready && state !== "failed") return <Ready />;
    // After a new version is put online, the old page's files are gone: only a reload finds the new ones.
    if (state === "failed") return <main className="mx-auto max-w-[760px] p-6"><LoadFailed what="this page" error={null} onRetry={() => (online ? location.reload() : setState("loading"))} /></main>;
    return <LoadingRows what="this page" className="mx-auto max-w-[760px] p-6" />;
  };
}

const quiet = () => {};
/** The code of the page in the address, at once. */
export const loadPage = (pathname: string) => { void all.find((p) => p.path === `/${pathname.split("/")[1]}`)?.get().catch(quiet); };
export const loadAll = () => Promise.all(all.map((p) => p.get()));
/** The rest, once the first page is up, so moving around doesn't wait and still works without internet. */
export function loadOthers(): () => void {
  const t = setTimeout(async () => { for (const p of all) await p.get().catch(quiet); }, 2500);
  return () => clearTimeout(t);
}
