import { useEffect, useRef, type ReactNode } from "react";

/** A form beside the page on desktop, or as a sheet from below on phones. */
export function PanelFrame({ inline, label, onClose, children }: { inline: boolean; label: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!inline) dialog.current?.showModal(); }, [inline]);
  return inline ? <aside className="panel glass-raised" aria-label={label}>{children}</aside>
    : <dialog ref={dialog} aria-label={label} className="panel glass-overlay" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>{children}</dialog>;
}
