import { useState } from "react";
import { useCategories, useCreateTransaction, useSetReceipt, useTwins, useUpdateTransaction, type BudgetData, type PhoneFile, type Transaction } from "@financetask/api";
import { addDays, dayTitle, errorText, fromLocalDateTime, fromMinor, parseAmount, PAYMENT_METHODS, paymentLabel, toLocalDate, toLocalTime, formatMoney, shortDate, type TransactionInput } from "@financetask/core";
import { Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, View } from "react-native";
import { isWaiting, saveOrWait } from "../lib/offline";
import { newId } from "../lib/id";
import { Button, Choice, Field, IconButton, T } from "./kit";
import { Receipt } from "./Receipt";
import { useCategoryColor } from "./theme";

const NONE = "none";
/** What was read from a message. `unread`: no payment was found in it. */
export type ReviewStart = Pick<Transaction, "id" | "type" | "title" | "categoryId" | "occurredAt" | "paymentMethod" | "notes"> & { amount: Transaction["amount"] | null; message: string | null; unread: boolean };
interface ReviewOf { start: ReviewStart; waiting: boolean; approve: (input: TransactionInput) => Promise<void>; reject: () => Promise<void>; error: string | null }

/** Add, edit or review a transaction. Mount it to open it. */
export function TransactionSheet({ editing, review, b, onClose, onDelete }: { editing?: Transaction; review?: ReviewOf; b: Pick<BudgetData, "timezone" | "currency">; onClose: () => void; onDelete?: (t: Transaction) => void }) {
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

  const [type, setType] = useState(from?.type ?? "expense");
  const [amount, setAmount] = useState(from?.amount ? String(fromMinor(from.amount)) : "");
  const [title, setTitle] = useState(from?.title ?? "");
  const [category, setCategory] = useState(from?.categoryId ?? NONE);
  const [date, setDate] = useState(openedDate);
  const [method, setMethod] = useState(from ? (from.paymentMethod ?? NONE) : "upi");
  const [notes, setNotes] = useState(from?.notes ?? "");
  const [tried, setTried] = useState(false);
  const [photo, setPhoto] = useState<PhoneFile | null>(null);
  const [sending, setSending] = useState(false);
  const receipt = useSetReceipt();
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
      occurredAt: date === openedDate ? opened.toISOString() : fromLocalDateTime(date, toLocalTime(opened, zone), zone),
      paymentMethod: method === NONE ? undefined : method,
      notes: notes.trim() || undefined,
    };
    if (review) return decide(() => review.approve(input));
    try {
      if (saved) await update.mutateAsync({ id: saved.id, input });
      else { const own = editing?.id ?? id;
        const how = await saveOrWait({ kind: "transaction", id: own, input, source: editing?.source === "shared_sms" ? "shared_sms" : "manual" }, () => create.mutateAsync({ ...input, id: own }));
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
            <View className="flex-row items-center justify-between rounded-md border border-borderStrong">
              <IconButton icon="back" label="One day earlier" onPress={() => setDate(addDays(date, -1))} />
              <T font="medium" accessibilityLiveRegion="polite">{dayTitle(date, today)}</T>
              <IconButton icon="next" label="One day later" disabled={date >= today} onPress={() => setDate(addDays(date, 1))} />
            </View>
            <View className="gap-s2">
              <T font="medium" className="text-small text-text2">{type === "income" ? "Received by" : "Paid with"}</T>
              <Choice options={[...new Set<string>([...PAYMENT_METHODS, method, NONE])].map((m) => ({ value: m, label: m === NONE ? "Not set" : (paymentLabel(m) ?? m) }))} value={method} onChange={setMethod} />
            </View>
            <Field label="Notes" placeholder="Optional" maxLength={500} value={notes} onChangeText={setNotes} />
            {!review && (saved ? <Receipt key={saved.receiptPath} of={saved} /> : <Receipt picked={photo} onPick={setPhoto} />)}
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
