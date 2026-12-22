import { useState } from "react";
import { useCategories, useCreateTransaction, useUpdateTransaction, type BudgetData, type Transaction } from "@financetask/api";
import { addDays, dayTitle, errorText, fromLocalDateTime, fromMinor, parseAmount, PAYMENT_METHODS, paymentLabel, toLocalDate, toLocalTime } from "@financetask/core";
import { KeyboardAvoidingView, Modal, Platform, ScrollView, View } from "react-native";
import { Button, Choice, Field, IconButton, T } from "./kit";
import { useCategoryColor } from "./theme";

const NONE = "none";

/** Add or edit a transaction. Mount it to open it. */
export function TransactionSheet({ editing, b, onClose, onDelete }: { editing?: Transaction; b: Pick<BudgetData, "timezone">; onClose: () => void; onDelete?: (t: Transaction) => void }) {
  const zone = b.timezone;
  const color = useCategoryColor();
  const categories = useCategories();
  const create = useCreateTransaction({ timeZone: zone });
  const update = useUpdateTransaction();
  const [opened] = useState(() => (editing ? new Date(editing.occurredAt) : new Date()));
  const openedDate = toLocalDate(opened, zone);
  const today = toLocalDate(new Date(), zone);

  const [type, setType] = useState(editing?.type ?? "expense");
  const [amount, setAmount] = useState(editing ? String(fromMinor(editing.amount)) : "");
  const [title, setTitle] = useState(editing?.title ?? "");
  const [category, setCategory] = useState(editing?.categoryId ?? NONE);
  const [date, setDate] = useState(openedDate);
  const [method, setMethod] = useState(editing ? (editing.paymentMethod ?? NONE) : "upi");
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [tried, setTried] = useState(false);

  const minor = parseAmount(amount);
  const busy = create.isPending || update.isPending;
  const failure = create.error ?? update.error;
  const noun = type === "income" ? "income" : "expense";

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
    try {
      if (editing) await update.mutateAsync({ id: editing.id, input });
      else await create.mutateAsync(input);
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
              <T font="semibold" accessibilityRole="header">{editing ? "Edit transaction" : `New ${noun}`}</T>
              <IconButton icon="close" label="Close" disabled={busy} onPress={onClose} />
            </View>
            <Field label="Amount" autoFocus={!editing} keyboardType="decimal-pad" placeholder="0.00" value={amount} onChangeText={setAmount} error={tried && minor === null ? "Enter an amount above 0, with up to 2 decimals" : null} />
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
              <IconButton icon="next" label="One day later" onPress={() => setDate(addDays(date, 1))} />
            </View>
            <View className="gap-s2">
              <T font="medium" className="text-small text-text2">{type === "income" ? "Received by" : "Paid with"}</T>
              <Choice options={[...new Set<string>([...PAYMENT_METHODS, method, NONE])].map((m) => ({ value: m, label: m === NONE ? "Not set" : (paymentLabel(m) ?? m) }))} value={method} onChange={setMethod} />
            </View>
            <Field label="Notes" placeholder="Optional" maxLength={500} value={notes} onChangeText={setNotes} />
            {failure && <T accessibilityRole="alert" className="text-small text-danger">{`Not saved. ${errorText(failure, "Check your connection and try again.")}`}</T>}
            <Button label={busy ? "Saving…" : editing ? "Save" : `Add ${noun}`} busy={busy} disabled={busy} onPress={() => void submit()} />
            {editing && onDelete && <Button kind="danger" label="Delete" disabled={busy} onPress={() => onDelete(editing)} />}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
