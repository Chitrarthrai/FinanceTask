import { useState } from "react";
import { useCategories, useCreateTransaction, useProfile, useRepeats, useSetReceipt, useSetRepeat, useTwins, useUpdateTransaction, type BudgetData, type PhoneFile, type Transaction } from "@financetask/api";
import { clock, dayTitle, nearDate, nextOccurrence, nth, type Frequency, errorText, fromLocalDateTime, fromMinor, parseAmount, PAYMENT_METHODS, paymentLabel, toLocalDate, toLocalTime, formatMoney, shortDate, type TransactionInput } from "@financetask/core";
import { Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, View } from "react-native";
import { isWaiting, saveOrWait } from "../lib/offline";
import { newId } from "../lib/id";
import { pickDate, pickTime } from "../lib/pickDate";
import { Button, Choice, Field, IconButton, T } from "./kit";
import { Receipt } from "./Receipt";
import { useCategoryColor } from "./theme";

const NONE = "none";
/** What was read from a message. `unread`: no payment was found in it. */
export type ReviewStart = Pick<Transaction, "id" | "type" | "title" | "categoryId" | "occurredAt" | "paymentMethod" | "notes"> & { amount: Transaction["amount"] | null; message: string | null; unread: boolean };
interface ReviewOf { start: ReviewStart; waiting: boolean; approve: (input: TransactionInput) => Promise<void>; reject: () => Promise<void>; error: string | null }

/** Add, edit or review a transaction. Mount it to open it. */
export interface EntryStart { type?: "expense" | "income"; amount?: number; title?: string; date?: string }
export function TransactionSheet({ editing, review, start, b, onClose, onDelete }: { editing?: Transaction; /** What a new one begins with. */ start?: EntryStart; review?: ReviewOf; b: Pick<BudgetData, "timezone" | "currency">; onClose: () => void; onDelete?: (t: Transaction) => void }) {
  const zone = b.timezone;
  const from = review?.start ?? editing;
  const [id] = useState(newId);
  const [deciding, setDeciding] = useState(false);
  const color = useCategoryColor();
  const categories = useCategories();
  const create = useCreateTransaction({ timeZone: zone });
  const update = useUpdateTransaction();
  const [opened] = useState(() => (from ? new Date(from.occurredAt) : new Date()));
  const openedDate = toLocalDate(opened, zone);
  const today = toLocalDate(new Date(), zone);

  const [type, setType] = useState(from?.type ?? start?.type ?? "expense");
  const [amount, setAmount] = useState(() => { const m = from?.amount ?? start?.amount; return m ? String(fromMinor(m)) : ""; });
  const [title, setTitle] = useState(from?.title ?? start?.title ?? "");
  const [category, setCategory] = useState(from?.categoryId ?? NONE);
  const [date, setDate] = useState(start?.date ?? openedDate);
  const openedTime = toLocalTime(opened, zone);
  const [time, setTime] = useState(openedTime);
  const occurredAt = date === openedDate && time === openedTime ? opened.toISOString() : fromLocalDateTime(date, time, zone);
  const rule = useRepeats().data?.find((r) => r.id === editing?.recurringRuleId && r.active);
  const current = rule && rule.frequency !== "none" ? rule.frequency : null;
  const [chosen, setChosen] = useState<Frequency | null>(); // not touched: it follows the rule
  const every = chosen === undefined ? current : chosen;
  const next = every && (every === current ? rule!.nextDate : nextOccurrence({ frequency: every, anchorDate: date }, date > today ? date : today));
  const setRepeat = useSetRepeat();
  const [method, setMethod] = useState(from ? (from.paymentMethod ?? NONE) : "upi");
  const [notes, setNotes] = useState(from?.notes ?? "");
  const [tried, setTried] = useState(false);
  const [photo, setPhoto] = useState<PhoneFile | null>(null);
  const [sending, setSending] = useState(false);
  const receipt = useSetReceipt(), demo = useProfile().data?.isDemo;
  const saved = editing && !isWaiting(editing.id) ? editing : undefined;

  const minor = parseAmount(amount);
  const busy = create.isPending || update.isPending || deciding || sending;
  const twin = useTwins(review && minor !== null ? { type, amount: minor, date } : null).data?.find((t) => t.id !== review?.start.id);
  const failure = create.error ?? update.error;
  const noun = type === "income" ? "income" : "expense";

  const decide = async (what: () => Promise<void>) => {
    setDeciding(true);
    try { await what(); onClose(); } catch { setDeciding(false); } // the reason comes back in `review.error`
  };
  const submit = async () => {
    setTried(true);
    if (minor === null || !title.trim()) return;
    const input = {
      type,
      amount: minor,
      title,
      categoryId: category === NONE ? null : category,
      occurredAt,
      paymentMethod: method === NONE ? undefined : method,
      notes: notes.trim() || undefined,
    };
    if (review) return decide(() => review.approve(input));
    try {
      if (saved) {
        await update.mutateAsync({ id: saved.id, input });
        if (every !== current) {
          setSending(true);
          try { await setRepeat.mutateAsync({ tx: saved, input, date, today, every }); } catch { return setSending(false); } // the rest is saved; the form says so
        }
      }
      else { const own = editing?.id ?? id;
        const how = await saveOrWait({ kind: "transaction", id: own, input, source: editing?.source === "shared_sms" ? "shared_sms" : "manual" }, () => create.mutateAsync({ ...input, id: own }));
        if (every) {
          setSending(true);
          const started = how === "saved" && (await setRepeat.mutateAsync({ tx: { id: own, recurringRuleId: null }, input, date, today, every }).then(() => true, () => false));
          if (!started) Alert.alert("Saved, but it doesn't repeat yet", `${how === "saved" ? "The repeat couldn't be started." : "There is no connection, and a repeat needs one."} Open the entry later to choose it again.`);
        }
        if (photo) {
          setSending(true);
          // The entry is in by now, so a receipt that can't be sent is no reason to call it failed.
          const sent = how === "saved" && (await receipt.mutateAsync({ tx: { id: own, receiptPath: null }, file: photo }).then(() => true, () => false));
          if (!sent) Alert.alert("Saved without its receipt", how === "saved" ? "The picture couldn't be sent. Open the entry to add it again." : "There is no connection. Once the entry has been sent, open it to add the picture again.");
        }
      }
      onClose();
    } catch {
      // shown below from the mutation's error; the form keeps what was typed
    }
  };

  return (
    <Modal transparent animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} className="flex-1 justify-end bg-black/50">
        <View accessibilityViewIsModal className="max-h-[92%] rounded-t-lg border border-border bg-surface1">
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 36, gap: 16 }}>
            <View className="flex-row items-center justify-between">
              <T font="semibold" accessibilityRole="header">{review ? "Check this one" : editing ? "Edit transaction" : `New ${noun}`}</T>
              <IconButton icon="close" label="Close" disabled={busy} onPress={onClose} />
            </View>
            {review?.start.message ? <View className="rounded-md bg-bg/60 p-s3"><T className="text-small text-text2">{review.start.message}</T></View> : null}
            {review?.start.unread && <T accessibilityRole="alert" className="text-small text-warning">Couldn't find a payment in this message. If it is one, fill in the rest by hand.</T>}
            {twin && <T accessibilityRole="alert" className="text-small text-warning">{`You already have ${formatMoney(twin.amount, b.currency)} · ${twin.title} on ${shortDate(twin.localDate)}. If it is the same one, reject this.`}</T>}
            <Field label="Amount" autoFocus={!from} keyboardType="decimal-pad" placeholder="0.00" value={amount} onChangeText={setAmount} error={tried && minor === null ? "Enter an amount above 0, with up to 2 decimals" : null} />
            <Choice options={[{ value: "expense", label: "Expense" }, { value: "income", label: "Income" }]} value={type} onChange={(t) => { setType(t); setCategory(NONE); }} />
            <Field label="Title" maxLength={120} value={title} onChangeText={setTitle} error={tried && !title.trim() ? "Give it a short title" : null} />
            <View className="gap-s2">
              <T font="medium" className="text-small text-text2">Category</T>
              {categories.isError && <T className="text-small text-danger">Couldn't load categories. You can still save without one.</T>}
              <Choice options={[...(categories.data ?? []).filter((c) => (c.kind === "income") === (type === "income")).map((c) => ({ value: c.id, label: c.name, dot: color(c.color) })), { value: NONE, label: "None" }]} value={category} onChange={setCategory} />
            </View>
            <View className="flex-row gap-s2">
              <View className="flex-[3]"><Button kind="outline" label={dayTitle(date, today)} accessibilityLabel={`Date, ${dayTitle(date, today)}`} disabled={busy} onPress={() => void pickDate(date, today).then((d) => { if (d) setDate(d); })} /></View>
              <View className="flex-[2]"><Button kind="outline" label={clock(occurredAt, zone)} accessibilityLabel={`Time, ${clock(occurredAt, zone)}`} disabled={busy} onPress={() => void pickTime(time).then((t) => { if (t) setTime(t); })} /></View>
            </View>
            <View className="gap-s2">
              <T font="medium" className="text-small text-text2">{type === "income" ? "Received by" : "Paid with"}</T>
              <Choice options={[...new Set<string>([...PAYMENT_METHODS, method, NONE])].map((m) => ({ value: m, label: m === NONE ? "Not set" : (paymentLabel(m) ?? m) }))} value={method} onChange={setMethod} />
            </View>
            {!review && (
              <View className="gap-s2">
                <T font="medium" className="text-small text-text2">Repeat</T>
                <Choice options={[{ value: NONE, label: "Doesn't repeat" }, ...(current === "daily" || current === "weekly" ? [{ value: current as string, label: current === "daily" ? "Every day" : "Every week" }] : []), { value: "monthly", label: `Every month on the ${nth(Number(date.slice(8)))}` }, { value: "yearly", label: `Every year on ${shortDate(date)}` }]} value={every ?? NONE} onChange={(v) => setChosen(v === NONE ? null : (v as Frequency))} />
                {next && <T className="text-caption text-text2">{`Next on ${nearDate(next, today)}. It is added by itself.${every === current ? " Changes here don't change what the repeat adds." : ""}`}</T>}
                {setRepeat.error && <T accessibilityRole="alert" className="text-small text-danger">{`Everything else is saved, but the repeat didn't change. ${errorText(setRepeat.error, "Try again.")}`}</T>}
              </View>
            )}
            <Field label="Notes" placeholder="Optional" maxLength={500} value={notes} onChangeText={setNotes} />
            {!review && (demo ? <T className="text-caption text-text2">Receipts are off in the demo: everyone trying it would see yours.</T> : saved ? <Receipt key={saved.receiptPath} of={saved} /> : <Receipt picked={photo} onPick={setPhoto} />)}
            {failure && <T accessibilityRole="alert" className="text-small text-danger">{`Not saved. ${errorText(failure, "Check your connection and try again.")}`}</T>}
            {review?.error && <T accessibilityRole="alert" className="text-small text-danger">{`Not saved. ${review.error}`}</T>}
            <Button label={busy ? "Saving…" : review ? "Approve" : editing ? "Save" : `Add ${noun}`} busy={busy} disabled={busy} onPress={() => void submit()} />
            {review && <Button kind="outline" label={review.waiting ? "Reject" : "Discard"} disabled={busy} onPress={() => void decide(review.reject)} />}
            {editing && onDelete && <Button kind="danger" label="Delete" disabled={busy} onPress={() => onDelete(editing)} />}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
