import { useBudget, useCardSaver, useNoteAction, type Card as Proposed, type NoteAction } from "@financetask/api";
import { errorText } from "@financetask/core";
import { useState } from "react";
import { View } from "react-native";
import { Button, Card, T } from "./kit";
import { ProposalCard } from "./ProposalCard";

const ACTIONS: [NoteAction, string][] = [["summarise", "Summarise"], ["improve", "Improve writing"], ["tasks", "Find tasks"]];

/** AI for one note. It shows what it made; the note changes only when that is asked for. */
export function NoteHelp({ body, onReplace }: { body: string; onReplace: (body: string) => void }) {
  const ask = useNoteAction(), b = useBudget().data;
  const [cards, setCards] = useState<Proposed[]>([]);
  const [from, setFrom] = useState(""); // the text it worked on
  const [before, setBefore] = useState<string | null>(null);
  const saver = useCardSaver((id, next) => setCards((list) => list.map((c) => (c.id === id ? { ...c, ...next } : c))));
  const run = (what: NoteAction) => { setBefore(null); setFrom(body); ask.mutate({ what, text: body }, { onSuccess: (r) => setCards(r.cards) }); };
  const r = ask.data, next = r && (r.what === "improve" ? r.text : `${r.text}\n\n${body}`);
  return (
    <View className="gap-s3 border-t border-border pt-s4">
      <T className="text-caption text-text2">AI for this note. It is sent to Google Gemini.</T>
      <View className="flex-row flex-wrap gap-s2">{ACTIONS.map(([what, label]) => <Button key={what} kind="outline" label={ask.isPending && ask.variables?.what === what ? "Working…" : label} disabled={ask.isPending || !body.trim()} onPress={() => run(what)} />)}</View>
      {ask.isError && <T accessibilityRole="alert" className="text-small text-danger">{errorText(ask.error, "Try again.")}</T>}
      {before !== null && <><T className="text-small">The note was changed.</T><Button kind="text" label="Undo the change" onPress={() => { onReplace(before); setBefore(null); }} /></>}
      {r && r.what !== "tasks" && (
        <Card className="gap-s3 border-primary p-s4">
          <T font="semibold" className="text-caption text-primary">{`${r.what === "improve" ? "Improved text" : "Summary"}. Not in your note yet`}</T>
          <T className="text-small">{r.text}</T>
          {r.what === "improve" && body !== from && <T className="text-caption text-warning">You changed the note since. Using this text drops those changes; Undo brings them back.</T>}
          <Button label={r.what === "improve" ? "Use this text" : "Put it at the top"} disabled={next!.length > 20000} onPress={() => { setBefore(body); onReplace(next!); ask.reset(); }} />
          <Button kind="text" label="Close the suggestion" onPress={() => ask.reset()} />
        </Card>
      )}
      {r?.what === "tasks" && (cards.length === 0 ? <T className="text-small text-text2">No tasks found in this note.</T> : b && cards.map((c) => <ProposalCard key={c.id} card={c} b={b} onConfirm={() => void saver.confirm(c)} onUndo={() => void saver.undo(c)} />))}
    </View>
  );
}
