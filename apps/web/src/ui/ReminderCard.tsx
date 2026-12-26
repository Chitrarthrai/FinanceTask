import { Icon, type IconName } from "./Icon";

interface Action { label: string; /** Said by a screen reader when the label alone is too short. */ about?: string; main?: boolean; busy?: boolean; run: () => void }
/** Comes up over any page and stays until it is answered. */
export function ReminderCard({ icon, title, detail, money, failed, actions, onOpen, onClose }: { icon: IconName; title: string; detail: string; money?: boolean; failed?: boolean; actions: Action[]; onOpen?: () => void; onClose: () => void }) {
  return (
    <section aria-label="Reminder" className="reminder glass-overlay fixed inset-x-2.5 top-2.5 z-20 flex flex-col gap-2.5 rounded-[22px]! p-3.5 lg:left-auto lg:right-6 lg:top-[84px] lg:w-[400px]">
      <div className="flex items-start gap-3">
        <span className="grid size-9 flex-none place-items-center rounded-[12px] bg-(--pill)"><Icon name={icon} size={18} /></span>
        <span role="alert" className="flex min-w-0 flex-1 flex-col">
          {onOpen ? <button type="button" className="wrap-anywhere line-clamp-2 cursor-pointer text-left text-small font-semibold hover:underline" onClick={onOpen}>{title}</button> : <b className="wrap-anywhere line-clamp-2 text-small font-semibold">{title}</b>}
          <span className={`text-caption text-text2 ${money ? "amt" : ""}`}>{failed ? "Not saved. Check your connection and try again." : detail}</span>
        </span>
        <button type="button" className="round -mr-1.5 -mt-1.5" aria-label="Dismiss" onClick={onClose}><Icon name="close" /></button>
      </div>
      <div className="flex flex-wrap gap-2">
        {actions.map((a) => <button key={a.label} type="button" className={`btn min-h-11! px-3.5! ${a.main ? "" : "btn-outline"}`} aria-label={a.about} disabled={a.busy} onClick={a.run}>{a.label}</button>)}
      </div>
    </section>
  );
}
