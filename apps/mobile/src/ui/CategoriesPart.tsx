import { categoryUse, useCategories, useSaveCategory, useTransactions, type BudgetData, type Category, type CategoryKind } from "@financetask/api";
import { amountAdvice, errorText, formatMoneyShort, fromMinor, monthRange, PALETTE, parseAmount, settingsOn } from "@financetask/core";
import { useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { Button, Card, Choice, Field, IconButton, Loaded, T } from "./kit";
import { useCategoryColor } from "./theme";

const GROUPS = [["fixed", "Fixed"], ["variable", "Variable"], ["pocket", "Pocket"], ["income", "Income"]] as const satisfies readonly (readonly [CategoryKind, string])[];

/** What went through each category in a month, and its limit. */
export function CategoriesPart({ b, month }: { b: BudgetData; month: string }) {
  const categories = useCategories();
  const list = useTransactions(month);
  const color = useCategoryColor();
  const [open, setOpen] = useState<Category | "new" | null>(null);
  const day = month === b.today.slice(0, 7) ? b.today : monthRange(month).end;
  const money = (v: number) => formatMoneyShort(v, b.currency);
  const query = { data: categories.data && list.data ? categoryUse(categories.data, list.data, settingsOn(b.plan, day), day) : undefined, error: categories.error ?? list.error, refetch: () => Promise.all([categories.refetch(), list.refetch()]) };
  return (
    <View className="gap-s3">
      <Button label="+ New category" onPress={() => setOpen("new")} />
      <Loaded query={query} what="your categories">
        {(uses) => uses.length === 0 ? <T className="py-s4 text-center text-text2">No categories yet. Group your spending to see where it goes.</T> : GROUPS.map(([kind, name]) => {
          const rows = uses.filter((u) => u.kind === kind).sort((x, y) => y.spent - x.spent || x.category.name.localeCompare(y.category.name));
          return rows.length > 0 && (
            <Card key={kind} className="py-s3">
              <T font="semibold" accessibilityRole="header" className="pb-s2 text-small text-text2">{name}</T>
              {rows.map((u) => {
                const share = u.planned ? u.spent / u.planned : null, over = kind === "pocket" && share !== null && share > 1, near = kind === "pocket" && share !== null && share >= 0.85;
                return (
                  <Pressable key={u.category.id} accessibilityRole="button" accessibilityLabel={`${u.category.name}, ${money(u.spent)}${u.planned === null ? "" : ` of ${money(u.planned)}`}${over ? ", over its limit" : ""}. Edit`} onPress={() => setOpen(u.category)} className="min-h-[56px] justify-center gap-s1 border-t border-border py-s2 active:opacity-70">
                    <View className="flex-row items-center gap-s2">
                      <View className="h-3 w-3 rounded-full" style={{ backgroundColor: color(u.category.color) }} />
                      <T font="medium" numberOfLines={1} className="min-w-0 flex-1 text-small text-text">{u.category.name}</T>
                      <T font="number" className={`text-small ${over ? "text-danger" : near ? "text-warning" : "text-text"}`}>{`${money(u.spent)}${u.planned === null ? "" : ` of ${money(u.planned)}`}`}</T>
                    </View>
                    {share !== null && <View className="h-1.5 overflow-hidden rounded-full bg-border"><View className="h-1.5 rounded-full" style={{ width: `${Math.min(100, share * 100)}%`, backgroundColor: color(u.category.color) }} /></View>}
                  </Pressable>
                );
              })}
            </Card>
          );
        })}
      </Loaded>
      {open && <CategorySheet key={open === "new" ? "new" : open.id} category={open === "new" ? undefined : open} all={categories.data ?? []} onClose={() => setOpen(null)} />}
    </View>
  );
}

function CategorySheet({ category, all, onClose }: { category?: Category; all: Category[]; onClose: () => void }) {
  const save = useSaveCategory();
  const show = useCategoryColor();
  const [name, setName] = useState(category?.name ?? "");
  const [kind, setKind] = useState<CategoryKind>(category?.kind ?? "pocket");
  const [color, setColor] = useState(category?.color ?? PALETTE[7].color);
  const [limit, setLimit] = useState(category?.monthlyLimit ? String(fromMinor(category.monthlyLimit)) : "");
  const [tried, setTried] = useState(false);
  const twin = all.some((c) => c.id !== category?.id && c.name.trim().toLowerCase() === name.trim().toLowerCase());
  const nameWrong = !name.trim() ? "Give it a name" : twin ? "You already have a category with this name" : null;
  const amount = limit.trim() ? parseAmount(limit) : null;
  const limitWrong = kind === "pocket" && limit.trim() && amount === null ? amountAdvice(limit) : null;
  const submit = async () => {
    setTried(true);
    if (nameWrong || limitWrong) return;
    // Only pocket limits are set here; a limit another group already has is left as it is.
    try { await save.mutateAsync({ id: category?.id, input: { name: name.trim(), kind, color, icon: category?.icon ?? null, monthlyLimit: kind === "pocket" ? amount : (category?.monthlyLimit ?? null) } }); onClose(); } catch { /* shown below; the form keeps what was typed */ }
  };
  return (
    <Modal transparent animationType="slide" onRequestClose={() => { if (!save.isPending) onClose(); }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} className="flex-1 justify-end bg-black/50">
        <View accessibilityViewIsModal className="max-h-[92%] rounded-t-lg border border-border bg-surface1">
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 36, gap: 16 }}>
            <View className="flex-row items-center justify-between">
              <T font="semibold" accessibilityRole="header">{category ? "Edit category" : "New category"}</T>
              <IconButton icon="close" label="Close" disabled={save.isPending} onPress={onClose} />
            </View>
            <Field label="Name" autoFocus={!category} maxLength={40} value={name} onChangeText={setName} error={tried ? nameWrong : null} />
            {category ? <T className="text-small text-text2">{`Group: ${GROUPS.find(([k]) => k === kind)![1]}. Changing the group and deleting are on the website, under Categories.`}</T> : (
              <View className="gap-s2"><T font="medium" className="text-small text-text2">Group</T><Choice options={GROUPS.map(([value, label]) => ({ value, label }))} value={kind} onChange={setKind} /></View>
            )}
            <View className="gap-s2"><T font="medium" className="text-small text-text2">Colour</T><Choice options={PALETTE.map((p) => ({ value: p.color as string, label: p.name, dot: show(p.color) }))} value={color} onChange={setColor} /></View>
            {kind === "pocket" && <Field label="Monthly limit" placeholder="No limit" keyboardType="decimal-pad" value={limit} onChangeText={setLimit} error={tried ? limitWrong : null} />}
            {save.error && <T accessibilityRole="alert" className="text-small text-danger">{`Not saved. ${errorText(save.error, "Check your connection and try again.")}`}</T>}
            <Button label={save.isPending ? "Saving…" : category ? "Save" : "Add category"} busy={save.isPending} disabled={save.isPending} onPress={() => void submit()} />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
