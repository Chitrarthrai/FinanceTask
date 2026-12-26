import { Icon } from "./Icon";

/** A message that stays in view wherever the page is scrolled, until it is used or closed. */
export function Notice({ children, wrong, raised, action, onAction, onClose }: { children: React.ReactNode; wrong?: boolean; /** Above the Undo message. */ raised?: boolean; action?: string; onAction?: () => void; onClose: () => void }) {
  return (
    <div className={`glass-overlay fixed inset-x-4 z-20 mx-auto flex max-w-[600px] items-center gap-3 rounded-[22px]! py-2 pl-4 pr-2 text-small ${raised ? "bottom-44 lg:bottom-28" : "bottom-24 lg:bottom-8"}`}>
      <span role={wrong ? "alert" : "status"} className={`min-w-0 flex-1 break-words ${wrong ? "text-danger" : ""}`}>{children}</span>
      {action && <button type="button" className="btn btn-outline min-h-11!" onClick={onAction}>{action}</button>}
      <button type="button" className="round" aria-label="Dismiss" onClick={onClose}><Icon name="close" /></button>
    </div>
  );
}
