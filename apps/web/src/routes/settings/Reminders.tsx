import { useSaveProfile, type Profile } from "@financetask/api";
import { errorText, QUIET, type QuietHours } from "@financetask/core";
import { AskNotify } from "../../ui/AskNotify";
import { DateField } from "../../ui/DateField";
import { Failure, Head, Saved } from "./parts";

export function RemindersSettings({ p }: { p: Profile }) {
  const save = useSaveProfile();
  // The switch moves at once; a failed save puts it back.
  const q = (save.isPending ? save.variables.quietHours : p.quietHours) ?? null;
  const set = (quietHours: QuietHours | null) => save.mutate({ quietHours });
  return (
    <div className="flex flex-col gap-3.5 border-t border-border pt-4">
      <Head title="Reminders and alerts" />
      <AskNotify always />
      <label className="flex min-h-[52px] items-center justify-between gap-3">
        <span><span className="block text-small">Quiet hours</span><span className="block text-caption text-text2">Nothing comes up by itself in these hours. It waits in the bell.</span></span>
        <input type="checkbox" role="switch" className="switch" disabled={save.isPending} checked={q !== null} onChange={(e) => set(e.target.checked ? QUIET : null)} />
      </label>
      {q && (
        <>
          <div className="grid grid-cols-2 gap-2.5">
            <DateField type="time" label="From" value={q.from} onChange={(from) => { if (from) set({ ...q, from }); }} onWrong={() => {}} />
            <DateField type="time" label="Until" value={q.until} onChange={(until) => { if (until) set({ ...q, until }); }} onWrong={() => {}} />
          </div>
          {q.from === q.until && <p className="text-caption text-text2">Both times are the same, so no hours are quiet.</p>}
          <label className="flex min-h-[52px] items-center justify-between gap-3">
            <span><span className="block text-small">Let urgent task reminders through</span><span className="block text-caption text-text2">Only tasks you mark Urgent</span></span>
            <input type="checkbox" role="switch" className="switch" disabled={save.isPending} checked={q.urgent} onChange={(e) => set({ ...q, urgent: e.target.checked })} />
          </label>
        </>
      )}
      <Failure>{save.error && `Not saved. ${errorText(save.error, "Try again.")}`}</Failure>
      <Saved show={save.isSuccess} />
    </div>
  );
}
