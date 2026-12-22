import { useEffect, useRef, useState } from "react";
import { downloadReceipt, receiptProblem, RECEIPT_TYPES, useApiClient, useSetReceipt, type Transaction } from "@financetask/api";
import { errorText, formatMoney, shortDate, type CurrencyCode } from "@financetask/core";
import { Icon } from "./Icon";

const isPdf = (path: string) => path.endsWith(".pdf");

/** The receipt under a saved transaction. It uploads by itself, so it never holds up saving the rest. */
export function ReceiptSlot({ tx, onView }: { tx: Transaction; onView: () => void }) {
  const set = useSetReceipt();
  const input = useRef<HTMLInputElement>(null);
  const job = useRef<AbortController | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const run = async (next: File | null) => {
    setFile(next);
    setNote(null);
    setProblem(next && receiptProblem(next));
    if (next && receiptProblem(next)) return;
    const mine = new AbortController();
    job.current = mine;
    try {
      const clean = await set.mutateAsync({ tx, file: next, signal: mine.signal });
      if (mine.signal.aborted) return;
      setFile(null);
      if (!clean) setNote("The old file couldn't be deleted from storage. It's no longer attached to anything.");
    } catch (e) {
      if (!mine.signal.aborted) setProblem(errorText(e, "The connection dropped"));
    }
  };
  const cancel = () => { job.current?.abort(); setFile(null); set.reset(); };
  const choose = () => input.current?.click();
  const busy = set.isPending && !job.current?.signal.aborted;

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-text2">Receipt</span>
      <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label="Receipt file" accept={RECEIPT_TYPES.join(",")} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void run(f); }} />
      {busy ? (
        <div role="status" className="flex flex-col gap-2 rounded-[16px] border border-borderStrong p-3.5">
          <span className="flex items-center gap-2.5"><span className="text-primary"><Icon name={file ? (tx.receiptPath ? "repeat" : "upload") : "receipt"} /></span><b className="min-w-0 flex-1 truncate text-small font-semibold">{!file ? "Removing…" : tx.receiptPath ? "Replacing…" : "Uploading…"}</b>{file && <button type="button" className="btn-text btn min-h-9!" onClick={cancel}>Cancel</button>}</span>
          <span className="truncate text-caption text-text2">{file ? `${file.name} · ${tx.receiptPath ? "the old receipt stays until this one is in" : "the transaction is already saved"}` : "The transaction stays"}</span>
          <span className="h-1.5 overflow-hidden rounded-full bg-(--track)" aria-hidden="true"><span className="working block h-full rounded-full bg-primary" /></span>
        </div>
      ) : problem ? (
        <div role="alert" className="flex flex-col gap-1.5 rounded-[16px] border border-danger/50 bg-danger/10 p-3.5">
          <span className="flex items-center gap-2.5 text-small font-semibold"><span className="text-danger"><Icon name="warn" /></span>{file ? "Couldn't upload" : "Couldn't remove it"}</span>
          <span className="text-caption text-text2">{problem}. {tx.receiptPath ? "The receipt you had is still attached." : "The transaction is saved without a receipt."}</span>
          <span className="-ml-3 flex">{(!file || !receiptProblem(file)) && <button type="button" className="btn btn-text min-h-9!" onClick={() => void run(file)}>Try again</button>}<button type="button" className="btn btn-text min-h-9!" onClick={choose}>Choose another</button></span>
        </div>
      ) : tx.receiptPath ? (
        <div className="flex items-center gap-3 rounded-[16px] border border-borderStrong p-3">
          <span className="grid h-14 w-11 flex-none place-items-center rounded-[6px] bg-[#fbf8f2] text-[#4a4238]" aria-hidden="true"><Icon name="receipt" /></span>
          <span className="min-w-0"><b className="block text-small font-semibold">Receipt attached</b><span className="text-caption text-text2">{isPdf(tx.receiptPath) ? "PDF" : "Photo"}</span>
            <span className="-ml-3 flex"><button type="button" className="btn btn-text min-h-9!" onClick={onView}>View</button><button type="button" className="btn btn-text min-h-9!" onClick={choose}>Replace</button><button type="button" className="btn btn-text min-h-9! text-danger!" onClick={() => void run(null)}>Remove</button></span>
          </span>
        </div>
      ) : (
        <button type="button" onClick={choose} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-[16px] border border-dashed border-borderStrong px-3.5 text-left">
          <span className="text-primary"><Icon name="plus" /></span><span><b className="block text-small font-semibold">Add a receipt</b><span className="text-caption text-text2">Photo or PDF, up to 5 MB</span></span>
        </button>
      )}
      {note && <p role="status" className="text-caption text-text2">{note}</p>}
    </div>
  );
}

/** Full-size receipt over the page. ← → goes through this month's receipts. */
export function ReceiptViewer({ list, id, currency, about, onMove, onClose }: {
  list: Transaction[]; id: string; currency: CurrencyCode; about: (t: Transaction) => string; onMove: (id: string) => void; onClose: () => void;
}) {
  const client = useApiClient();
  const dialog = useRef<HTMLDialogElement>(null);
  const [turn, setTurn] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [shown, setShown] = useState<{ path: string; url?: string; error?: string }>();
  const at = list.findIndex((t) => t.id === id);
  const tx = list[at] as Transaction | undefined;
  const path = tx?.receiptPath;

  useEffect(() => dialog.current?.showModal(), []);
  useEffect(() => {
    if (!path) return;
    let url: string | undefined;
    let gone = false;
    downloadReceipt(client, path).then(
      (blob) => { if (!gone) { url = URL.createObjectURL(blob); setShown({ path, url }); } },
      (e: unknown) => { if (!gone) setShown({ path, error: errorText(e, "Check your connection and try again") }); },
    );
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [client, path]);

  if (!tx || !path) return null;
  const now = shown?.path === path ? shown : undefined;
  const move = (n: number) => {
    const to = list[at + n];
    if (to) { setTurn(0); setZoom(1); onMove(to.id); }
  };
  return (
    <dialog ref={dialog} className="viewer glass-overlay" aria-label={`Receipt for ${tx.title}, ${formatMoney(tx.amount, currency)}`} onClose={onClose} onKeyDown={(e) => { if (e.key === "ArrowLeft") move(-1); if (e.key === "ArrowRight") move(1); }}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0"><b className="block truncate font-semibold">{tx.title} · <span className="amt">{formatMoney(tx.amount, currency)}</span></b><span className="text-caption text-text2">{shortDate(tx.localDate)} · {about(tx)}</span></div>
        <button type="button" className="round border border-borderStrong" aria-label="Close receipt" onClick={onClose}><Icon name="close" /></button>
      </div>
      <div className="grid h-[min(560px,58dvh)] place-items-center overflow-auto rounded-[16px] bg-[#2e2a26] text-[#eee7dc]">
        {!now ? <p role="status">Opening…</p> : now.error ? <p role="alert" className="p-6 text-center">Couldn't open it. {now.error}</p> : isPdf(path) ? (
          <a className="btn" href={now.url} target="_blank" rel="noreferrer">Open the PDF</a>
        ) : (
          <img key={now.url} src={now.url} alt={`Receipt for ${tx.title}`} className="max-h-full max-w-full object-contain transition-transform" style={{ transform: `rotate(${turn}deg) scale(${zoom})` }} onError={() => setShown({ path, error: "This browser can't show this kind of photo. Remove it and add a JPG or PNG." })} />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!isPdf(path) && <><button type="button" className="btn btn-outline min-h-11!" onClick={() => setZoom(zoom >= 3 ? 1 : zoom + 1)}><Icon name="zoom" size={18} />Zoom {zoom}×</button><button type="button" className="btn btn-outline min-h-11!" onClick={() => setTurn(turn + 90)}><Icon name="rotate" size={18} />Rotate</button></>}
        {now?.url && <a className="btn btn-outline min-h-11!" href={now.url} download={`receipt-${tx.localDate}.${path.split(".").pop()}`}><Icon name="download" size={18} />Download</a>}
        <span className="ml-auto flex items-center">
          <button type="button" className="round disabled:opacity-40" aria-label="Newer receipt" disabled={at === 0} onClick={() => move(-1)}><Icon name="back" /></button>
          <span className="num text-[13px] text-text2">{at + 1} of {list.length}</span>
          <button type="button" className="round disabled:opacity-40" aria-label="Older receipt" disabled={at === list.length - 1} onClick={() => move(1)}><Icon name="next" /></button>
        </span>
      </div>
    </dialog>
  );
}
