import { useAssistant, useProfile, type BudgetData, type Card } from "@financetask/api";
import { errorText, monthName } from "@financetask/core";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, ScrollView, View } from "react-native";
import { toBase64 } from "../lib/ai";
import { pickPicture } from "../lib/picture";
import { Button, Field, IconButton, T } from "./kit";
import { ProposalCard } from "./ProposalCard";

/** It stays in the background when closed, so the conversation is still there when it is opened again. */
export function AssistantSheet({ b, open, first, scanNow = 0, onEdit, onClose }: { b: BudgetData; open: boolean; first: string; /** A new number opens the camera. */ scanNow?: number; onEdit: (c: Card) => void; onClose: () => void }) {
  const a = useAssistant(), demo = useProfile().data?.isDemo;
  const [text, setText] = useState(first);
  const [taken, setTaken] = useState(first);
  if (first !== taken) { setTaken(first); if (first) setText(first); }
  const [wrong, setWrong] = useState<string | null>(null);
  const page = useRef<ScrollView>(null);
  useEffect(() => { const timer = setTimeout(() => page.current?.scrollToEnd(), 100); return () => clearTimeout(timer); }, [a.messages.length, a.pending, a.problem]);
  const off = a.pending || a.limit || !a.known;
  const send = (say: string) => { if (off || !say.trim()) return; setWrong(null); setText(""); void a.send(say); };
  const scan = async (from: "camera" | "gallery") => {
    setWrong(null);
    try { const file = await pickPicture(from); if (file) await a.scan({ name: "photo", type: file.type, data: toBase64(file.data), file }); } catch (e) { setWrong(errorText(e, "Couldn't open that picture.")); }
  };
  const scanned = useRef(0);
  useEffect(() => {
    if (!open || off || scanned.current === scanNow) return; // it waits until a scan can be sent
    scanned.current = scanNow;
    void scan("camera");
  });
  const month = monthName(b.today.slice(0, 7));
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} className="flex-1 justify-end bg-black/50">
        <View accessibilityViewIsModal className="h-[92%] gap-s3 rounded-t-lg border border-border bg-surface1 p-s5">
          <View className="flex-row items-center gap-s2">
            <View className="min-w-0 flex-1">
              <T font="semibold" accessibilityRole="header">Assistant</T>
              <T className="text-caption text-text2">{a.usage ? `${a.usage.used} of ${a.usage.allowed} ${demo ? "demo requests " : ""}today` : "Proposes, never saves without you"}</T>
            </View>
            {a.messages.length > 0 && <Button kind="text" label="Clear" disabled={a.pending} onPress={a.clear} />}
            <IconButton icon="close" label="Close" onPress={onClose} />
          </View>
          <ScrollView ref={page} className="flex-1" keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 8 }}>
            {a.messages.length === 0 && !a.pending && !a.problem && <>
              <T font="display" className="text-h3 text-text">Ask about your money, or tell me what to add.</T>
              <T className="text-small text-text2">{`I can read ${month}'s totals and propose transactions or tasks. You confirm each one.`}</T>
              {["How much can I spend this weekend?", `What did I spend most on in ${month}?`, "Add 250 for Zomato lunch today", "Remind me to pay rent on the 1st"].map((x) => <Button key={x} kind="outline" label={x} disabled={off} onPress={() => send(x)} />)}
            </>}
            {a.messages.map((m) => (
              <View key={m.id} className="gap-s2">
                <View accessible accessibilityLabel={`${m.role === "user" ? "You" : "Assistant"}: ${m.text}`} className={`max-w-[88%] rounded-lg px-s4 py-s3 ${m.role === "user" ? "self-end bg-primary" : "self-start border border-border"}`}><T className={`text-small ${m.role === "user" ? "text-primaryOn" : "text-text"}`}>{m.text}</T></View>
                {m.cards.map((c) => <ProposalCard key={c.id} card={c} b={b} onConfirm={() => void a.confirm(c)} onUndo={() => void a.undo(c)} onEdit={() => { a.change(c.id, { at: "undone", note: "Opened in the form." }); onEdit(c); }} />)}
              </View>
            ))}
            {a.pending && <View accessibilityLiveRegion="polite" className="flex-row items-center gap-s2"><ActivityIndicator /><T className="text-small text-text2">Thinking…</T></View>}
            {a.problem && !a.limit && <View accessibilityRole="alert" className="gap-s2 rounded-md border border-danger p-s4">
              <T font="semibold" className="text-small">The assistant couldn't answer</T><T className="text-small text-text2">{a.problem}</T>
              {a.failed && <Button kind="outline" label="Try again" onPress={() => void (a.failed!.scan ? a.scan(a.failed!.scan) : a.send(a.failed!.text))} />}
            </View>}
            {a.limit && <View accessibilityRole="alert" className="gap-s1 rounded-md border border-warning p-s4">
              <T font="semibold" className="text-small text-warning">{a.usage ? `${a.usage.allowed} of ${a.usage.allowed} requests used today` : "No requests left today"}</T>
              <T className="text-small text-text2">{`It starts again at midnight.${demo ? " All visitors of the demo share these. With your own account you get your own." : ""}`}</T>
            </View>}
          </ScrollView>
          {wrong && <T accessibilityRole="alert" className="text-small text-danger">{wrong}</T>}
          <Field label="Your question" multiline maxLength={1000} editable={!a.limit} placeholder={a.limit ? "Limit reached · back at midnight" : "Ask, or add something…"} value={text} onChangeText={setText} />
          <View className="flex-row flex-wrap items-center gap-s2">
            <Button label="Send" disabled={off || !text.trim()} onPress={() => send(text)} />
            <Button kind="outline" label="Scan receipt" disabled={off} onPress={() => void scan("camera")} />
            <Button kind="text" label="From gallery" disabled={off} onPress={() => void scan("gallery")} />
          </View>
          <T className="text-caption text-text2">Your question, this month's summary and any receipt you scan are sent to Google Gemini to answer. It can be wrong.</T>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
