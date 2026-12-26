import { useSaveBudget, type BudgetData } from "@financetask/api";
import { amountAdvice, budgetOn, errorText, formatMoneyShort, monthName, parseAmount, planAfter, type BudgetSettings } from "@financetask/core";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { Button, Card, Field, IconButton, T } from "../ui/kit";

interface Line { key: number; name: string; amount: string }
type Kind = "fixed" | "variable";
const lines = (names: string[], from: number): Line[] => names.map((name, i) => ({ key: from + i, name, amount: "" }));

/** Empty is 0. Throws with the field's name when it isn't an amount. */
function read(text: string, field: string): number {
  if (/^0*\.?0*$/.test(text.trim())) return 0;
  const amount = parseAmount(text);
  if (amount === null) throw new Error(`${field}: ${amountAdvice(text)}`);
  return amount;
}

/** The first budget, on one page. The number at the end follows what is typed. */
export function SetupScreen({ b, onClose }: { b: BudgetData; onClose: () => void }) {
  const save = useSaveBudget();
  const [salary, setSalary] = useState("");
  const [costs, setCosts] = useState<Record<Kind, Line[]>>({ fixed: lines(["Rent", "Maid", "Insurance"], 0), variable: lines(["Electricity", "Internet"], 10) });
  const [savings, setSavings] = useState("20");
  const [emergency, setEmergency] = useState("");
  const [spent, setSpent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const month = monthName(b.today.slice(0, 7)), first = b.today.endsWith("-01"); // on the 1st nothing can have been spent before
  const put = (kind: Kind, ls: Line[]) => setCosts({ ...costs, [kind]: ls });

  const form = (): { settings: BudgetSettings; alreadySpent: number } => {
    const monthlySalary = read(salary, "Salary");
    if (monthlySalary === 0) throw new Error("Salary: enter an amount above 0.");
    const used = (kind: Kind) => costs[kind].filter((l) => l.amount.trim()).map((l) => {
      if (!l.name.trim()) throw new Error("Give every cost a name.");
      return { name: l.name.trim(), amount: read(l.amount, l.name.trim()) };
    });
    const fixed = used("fixed"), variable = used("variable");
    // Payments are found by the cost's name, so two costs can't share one.
    const names = [...fixed, ...variable].map((l) => l.name.toLowerCase()), twice = names.findIndex((n, i) => names.indexOf(n) !== i);
    if (twice >= 0) throw new Error(`You have two costs called “${[...fixed, ...variable][twice].name}”. Rename or remove one.`);
    const value = savings.trim() === "" ? 0 : Number(savings);
    if (!(value >= 0 && value <= 100)) throw new Error("Savings: enter a percentage from 0 to 100.");
    return { settings: { monthlySalary, fixed, variable, savings: { mode: "percent", value }, emergencyFund: read(emergency, "Emergency fund"), salaryDay: 1 }, alreadySpent: first ? 0 : read(spent, "Already spent") };
  };
  let daily: number | null = null;
  try {
    const { settings, alreadySpent } = form();
    daily = budgetOn(planAfter(b.plan, settings, b.today, alreadySpent).plan, b.spends.filter((s) => s.localDate <= b.today), b.today).dailyAllowance;
  } catch { /* not finished yet */ }

  const submit = async () => {
    setError(null);
    let ready: ReturnType<typeof form>;
    try { ready = form(); } catch (e) { return setError((e as Error).message); }
    try { await save.mutateAsync({ ...ready.settings, alreadySpent: ready.alreadySpent }); onClose(); } catch (e) { setError(`Couldn't save your budget. ${errorText(e, "Try again.")} Your answers are still here.`); }
  };

  const list = (kind: Kind, title: string, hint: string) => (
    <Card className="gap-s3">
      <T font="semibold" accessibilityRole="header">{title}</T>
      <T className="text-small text-text2">{hint}</T>
      {costs[kind].map((l, i) => {
        const name = l.name.trim() || `Cost ${i + 1}`, set = (c: Partial<Line>) => put(kind, costs[kind].map((x) => (x.key === l.key ? { ...x, ...c } : x)));
        return (
          <View key={l.key} className="flex-row items-end gap-s2">
            <View className="flex-1"><Field label={`Cost ${i + 1}`} maxLength={60} value={l.name} onChangeText={(v) => set({ name: v })} /></View>
            <View className="flex-1"><Field label={`${name}, a month`} keyboardType="decimal-pad" placeholder="0" value={l.amount} onChangeText={(v) => set({ amount: v })} /></View>
            <IconButton icon="close" label={`Remove ${name}`} onPress={() => put(kind, costs[kind].filter((x) => x.key !== l.key))} />
          </View>
        );
      })}
      <Button kind="text" label="+ Add another" accessibilityLabel={`Add another to ${title}`} onPress={() => put(kind, [...costs[kind], { key: Date.now(), name: "", amount: "" }])} />
    </Card>
  );

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 16 }}>
      <View className="flex-row items-center justify-between">
        <T font="display" accessibilityRole="header" className="text-h2 text-text">Your budget</T>
        <Button kind="text" label="Finish later" disabled={save.isPending} onPress={onClose} />
      </View>
      <Card className="gap-s3">
        <Field label="Salary each month, after tax" keyboardType="decimal-pad" placeholder="0" value={salary} onChangeText={setSalary} />
      </Card>
      {list("fixed", "Fixed costs", "What you pay no matter what. Rows without an amount are left out.")}
      {list("variable", "Bills that change", "Your best guess for a month.")}
      <Card className="gap-s3">
        <Field label="Savings, % of salary" keyboardType="decimal-pad" maxLength={5} value={savings} onChangeText={setSavings} />
        <Field label="Emergency fund, if you have one" keyboardType="decimal-pad" placeholder="0" value={emergency} onChangeText={setEmergency} />
        {!first && <Field label={`Pocket money already spent in ${month}`} keyboardType="decimal-pad" placeholder="0" value={spent} onChangeText={setSpent} />}
        {!first && <T className="text-caption text-text2">Not rent and not bills, and nothing you already added here. A rough number is fine.</T>}
      </Card>
      <T accessibilityLiveRegion="polite" className="text-center text-text2">{daily === null ? "Your daily amount shows here." : daily > 0 ? `That is ${formatMoneyShort(daily, b.currency)} for today.` : "That leaves no pocket money for the rest of the month."}</T>
      {error && <T accessibilityRole="alert" className="text-small text-danger">{error}</T>}
      <Button label={save.isPending ? "Saving…" : "Finish · see today"} busy={save.isPending} disabled={save.isPending} onPress={() => void submit()} />
    </ScrollView>
  );
}
