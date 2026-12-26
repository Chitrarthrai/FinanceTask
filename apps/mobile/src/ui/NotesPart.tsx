import { useDeleteNote, useNotes, useSaveNote, type Note } from "@financetask/api";
import { clock, errorText, shortDate, toLocalDate, type LocalDate } from "@financetask/core";
import { useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { isWaiting, onServer, putAside, saveOrWait, takeBack, useOffline } from "../lib/offline";
import { aiOn } from "../lib/ai";
import { NoteHelp } from "./NoteHelp";
import { newId } from "../lib/id";
import { Button, Card, Choice, Field, IconButton, Loaded, T } from "./kit";

const nameOf = (n: Pick<Note, "title" | "body">) => n.title.trim() || n.body.trim().split("\n")[0] || "Untitled";

const blank = (): Note => ({ id: newId(), title: "", body: "", pinned: false, taskId: null, updatedAt: "" });

export function NotesPart({ zone, today, onUndo, startNew }: { startNew?: boolean; zone: string; today: LocalDate; onUndo: (text: string, run: () => Promise<unknown>) => void }) {
  const notes = useNotes();
  const remove = useDeleteNote();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<Note | null>(() => (startNew ? blank() : null));
  const unsent = useOffline().waiting;
  const q = search.trim().toLowerCase();
  const when = (iso: string) => { const day = toLocalDate(new Date(iso), zone); return day === today ? clock(iso, zone) : shortDate(day); };
  const drop = async (n: Note) => {
    // A note only this phone has. One the server knows too still has to be deleted there.
    const was = isWaiting(n.id) && !onServer("notes", n.id) ? takeBack(n.id) : undefined;
    if (was) return onUndo(`Deleted “${nameOf(n)}”`, async () => putAside(was));
    await remove.mutateAsync({ id: n.id, deleted: true });
    takeBack(n.id);
    onUndo(`Deleted “${nameOf(n)}”`, () => remove.mutateAsync({ id: n.id, deleted: false }));
  };
  return (
    <View className="gap-s3">
      <Button label="+ New note" onPress={() => setOpen(blank())} />
      <Loaded query={notes} what="your notes">
        {(all) => {
          const list = all.filter((n) => !q || `${n.title}\n${n.body}`.toLowerCase().includes(q));
          return (
            <>
              {all.length > 0 && <Field label="Search notes" autoCorrect={false} value={search} onChangeText={setSearch} />}
              {list.length === 0 && <T className="py-s4 text-center text-text2">{q ? `No notes mention “${search.trim()}”.` : "No notes yet. Jot down plans, lists or anything you'll want later."}</T>}
              {list.map((n) => (
                <Pressable key={n.id} accessibilityRole="button" accessibilityLabel={`Open ${nameOf(n)}`} onPress={() => setOpen(n)}>
                  <Card className="gap-s1 py-s3">
                    <T font="semibold" numberOfLines={1}>{nameOf(n)}</T>
                    {n.title.trim() && n.body.trim() ? <T numberOfLines={2} className="text-small text-text2">{n.body.trim()}</T> : null}
                    <T className="text-caption text-text2">{`${n.pinned ? "Pinned · " : ""}${when(n.updatedAt)}${unsent.some((w) => w.id === n.id) ? " · Not sent yet" : ""}`}</T>
                  </Card>
                </Pressable>
              ))}
            </>
          );
        }}
      </Loaded>
      {open && <NoteSheet key={open.id} note={open} onClose={() => setOpen(null)} onDelete={drop} />}
    </View>
  );
}

/** Closing saves. If that fails the note stays open with its text. */
function NoteSheet({ note, onClose, onDelete }: { note: Note; onClose: () => void; onDelete: (n: Note) => Promise<void> }) {
  const save = useSaveNote();
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [pinned, setPinned] = useState(note.pinned);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isNew = note.updatedAt === "";
  const now = { ...note, title, body, pinned };
  const changed = title !== note.title || body !== note.body || pinned !== note.pinned;
  const empty = isNew && !title.trim() && !body.trim();
  const keep = () => { const input = { id: note.id, title, body, pinned, taskId: note.taskId }; return saveOrWait({ kind: "note", id: note.id, input }, () => save.mutateAsync(input)); };
  const run = async (what: () => Promise<unknown>, failed: string) => {
    if (busy) return;
    setBusy(true); setError(null);
    try { await what(); onClose(); } catch (e) { setError(`${failed} ${errorText(e, "Check your connection and try again.")}`); setBusy(false); }
  };
  const close = () => void run(async () => { if (changed && !empty) await keep(); }, "Not saved. Your text is still here.");
  // What was typed last belongs in the note that Undo brings back.
  const drop = () => void run(async () => { if (changed) await keep(); await onDelete(now); }, "Couldn't delete it.");
  return (
    <Modal animationType="slide" transparent onRequestClose={close}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} className="flex-1 justify-end bg-black/50">
        <View accessibilityViewIsModal className="max-h-[92%] rounded-t-lg border border-border bg-surface1">
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 36, gap: 16 }}>
            <View className="flex-row items-center justify-between">
              <T font="semibold" accessibilityRole="header">{isNew ? "New note" : "Note"}</T>
              <IconButton icon="close" label="Close" disabled={busy} onPress={close} />
            </View>
            <Field label="Title" autoFocus={isNew} maxLength={120} value={title} onChangeText={setTitle} />
            <Field label="Text" multiline textAlignVertical="top" maxLength={20000} numberOfLines={8} value={body} onChangeText={setBody} />
            {aiOn() && <NoteHelp body={body} onReplace={setBody} />}
            <Choice options={[{ value: "no", label: "Not pinned" }, { value: "yes", label: "Pinned" }]} value={pinned ? "yes" : "no"} onChange={(v) => setPinned(v === "yes")} />
            {error && <T accessibilityRole="alert" className="text-small text-danger">{error}</T>}
            <Button label={busy ? "Saving…" : "Save"} busy={busy} disabled={busy} onPress={close} />
            {error && <Button kind="text" label="Close without saving" onPress={onClose} />}
            {!isNew && <Button kind="danger" label="Delete" disabled={busy} onPress={drop} />}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
