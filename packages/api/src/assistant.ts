import { aiFacts, readyToSave, toLocalDate, type Proposal, type Ready } from "@financetask/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { errorText } from "@financetask/core";
import { useApiClient, useBudget, useCategories, useCreateTask, useCreateTransaction, useDeleteTask, useDeleteTransaction, useProfile, useSetReceipt, useTasks, useTransactions } from "./hooks";
import type { Transaction } from "./mappers";
import { AI_LIMIT, askAi, fetchAiUsage, type NoteAction } from "./queries/ai";
import type { ApiError } from "./errors";
import { fileId, type PhoneFile } from "./queries/files";

/** A picture to read, and the file itself to keep with the expense. */
export interface Scan { name: string; type: string; data: string; file: File | PhoneFile }
export interface Card { id: string; proposal: Proposal; ready: Ready; at: "open" | "busy" | "saved" | "undone"; problem?: string; note?: string; tx?: Transaction; scan?: Scan }
export interface Message { id: string; role: "user" | "assistant"; text: string; cards: Card[] }

export function useAiUsage() {
  const client = useApiClient(), today = useBudget().data?.today, demo = useProfile().data?.isDemo;
  return useQuery({ queryKey: ["ai-usage", today, demo], enabled: today !== undefined && demo !== undefined, queryFn: () => fetchAiUsage(client, today!, demo!) });
}

/** Turns proposals into cards, leaving out what couldn't be saved anyway. */
function useCards() {
  const b = useBudget().data, categories = useCategories().data, past = useTransactions(b?.today.slice(0, 7) ?? "2000-01").data;
  return (list: Proposal[], scan?: Scan): Card[] => !b ? [] : list.flatMap((proposal) => {
    const ready = readyToSave(proposal, { today: toLocalDate(new Date(), b.timezone), timezone: b.timezone, now: new Date(), categories: categories ?? [], past: past ?? [] });
    return ready ? [{ id: fileId(), proposal, ready, at: "open" as const, ...(scan && { scan }) }] : [];
  });
}

/** Saves a card when it is confirmed, and takes it back. `change` puts the new state on screen. */
export function useCardSaver(change: (id: string, next: Partial<Card>) => void) {
  const timeZone = useBudget().data?.timezone;
  const add = useCreateTransaction({ timeZone, source: "ai" }), remove = useDeleteTransaction(), addTask = useCreateTask(), removeTask = useDeleteTask(), receipt = useSetReceipt();
  const busy = useRef(new Set<string>()); // two quick taps save once
  const run = async (c: Card, job: () => Promise<Partial<Card>>, wrong: string) => {
    if (busy.current.has(c.id)) return;
    busy.current.add(c.id);
    change(c.id, { at: "busy", problem: undefined });
    try { change(c.id, await job()); } catch (e) { change(c.id, { at: c.at, problem: `${wrong} ${errorText(e, "Check your connection and try again.")}` }); }
    busy.current.delete(c.id);
  };
  return {
    // The card's own id is the row's id, so trying again can't add it twice.
    confirm: (c: Card) => run(c, async () => {
      if (c.ready.kind === "task") { await addTask.mutateAsync({ id: c.id, input: c.ready.input }); return { at: "saved" }; }
      const tx = await add.mutateAsync({ ...c.ready.input, id: c.id });
      if (!c.scan) return { at: "saved", tx };
      try { await receipt.mutateAsync({ tx, file: c.scan.file }); return { at: "saved", tx, note: "The receipt is attached." }; } catch { return { at: "saved", tx, note: "The receipt couldn't be attached. You can add it from the transaction." }; }
    }, "Not saved."),
    undo: (c: Card) => run(c, async () => {
      if (c.ready.kind === "task") await removeTask.mutateAsync({ id: c.id, deleted: true });
      else await remove.mutateAsync({ id: c.id, month: c.ready.date.slice(0, 7) });
      return { at: "undone" };
    }, "Still saved."),
  };
}

export function useAssistant() {
  const client = useApiClient(), qc = useQueryClient(), cards = useCards();
  const b = useBudget().data, categories = useCategories().data, tasks = useTasks().data;
  const month = useTransactions(b?.today.slice(0, 7) ?? "2000-01").data;
  const usage = useAiUsage();
  const [messages, setMessages] = useState<Message[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ text: string; scan?: Scan } | null>(null);
  const change = (id: string, next: Partial<Card>) => setMessages((list) => list.map((m) => ({ ...m, cards: m.cards.map((c) => (c.id === id ? { ...c, ...next } : c)) })));
  const saver = useCardSaver(change);
  const ask = useMutation({ mutationFn: (v: Parameters<typeof askAi>[1]) => askAi(client, v), onSettled: () => qc.invalidateQueries({ queryKey: ["ai-usage"] }) });
  const asking = useRef(false);

  // Everything it needs to answer about has to be here, or it would call a full month empty.
  const known = Boolean(b && categories && tasks && month);
  const go = async (text: string, scan?: Scan) => {
    if (asking.current || !b || !known) return;
    asking.current = true;
    setProblem(null); setFailed(null);
    const before = messages;
    setMessages([...before, { id: fileId(), role: "user", text, cards: [] }]);
    const today = toLocalDate(new Date(), b.timezone);
    try {
      const a = await ask.mutateAsync(scan
        ? { action: "receipt", today, file: { type: scan.type, data: scan.data }, categories: categories!.filter((c) => c.kind !== "income").map((c) => c.name) }
        : { action: "chat", today, facts: aiFacts(b, categories!, month!, tasks!), messages: [...before.map((m) => ({ role: m.role, text: m.text })), { role: "user" as const, text }].slice(-12) });
      const list = cards(a.proposals, scan);
      const say = a.text || (list.length ? "Here is what I read. Check it before you confirm." : "I couldn't read a total on that. Add it by hand, or try a sharper picture.");
      setMessages((now) => [...now, { id: fileId(), role: "assistant", text: say, cards: list }]);
    } catch (e) {
      setMessages(before);
      setFailed({ text, scan });
      setProblem(errorText(e, "The assistant didn't answer."));
    }
    asking.current = false;
  };
  const spent = usage.data ? usage.data.used >= usage.data.allowed : false;
  return {
    messages, pending: ask.isPending, problem, usage: usage.data, known, change, ...saver,
    /** No more today. */
    limit: spent || (ask.error as ApiError | null)?.code === AI_LIMIT,
    /** What wasn't answered, to try again or change. */
    failed,
    send: (text: string) => go(text.trim()),
    scan: (s: Scan) => go(`Receipt: ${s.name}`, s),
    clear: () => { setMessages([]); setProblem(null); setFailed(null); },
  };
}
export type Assistant = ReturnType<typeof useAssistant>;

/** Summarise, improve, or find the tasks in a note. The note itself is never changed from here. */
export function useNoteAction() {
  const client = useApiClient(), qc = useQueryClient(), cards = useCards(), today = useBudget().data?.today;
  return useMutation<{ what: NoteAction; text: string; cards: Card[] }, Error, { what: NoteAction; text: string }>({
    mutationFn: async ({ what, text }) => { const a = await askAi(client, { action: "note", what, text, today: today ?? new Date().toISOString().slice(0, 10) }); return { what, text: a.text, cards: cards(a.proposals.filter((p) => p.kind === "task")) }; },
    onSettled: () => qc.invalidateQueries({ queryKey: ["ai-usage"] }),
  });
}
