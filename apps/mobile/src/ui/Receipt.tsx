import { downloadReceipt, useApiClient, useSetReceipt, type PhoneFile, type Transaction } from "@financetask/api";
import { errorText } from "@financetask/core";
import { useState } from "react";
import { Image, Modal, View } from "react-native";
import { pickPicture, toUri } from "../lib/picture";
import { Button, IconButton, T } from "./kit";

/**
 * The receipt of an entry. On a saved one every change counts at once. On a new one (`onPick`) the picture is kept
 * until the entry is saved.
 */
export function Receipt({ of, picked, onPick }: { of?: Pick<Transaction, "id" | "receiptPath">; picked?: PhoneFile | null; onPick?: (file: PhoneFile | null) => void }) {
  const client = useApiClient();
  const set = useSetReceipt();
  const [path, setPath] = useState(of?.receiptPath ?? null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ bad: boolean; text: string } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const has = path !== null || !!picked;
  const run = async (what: () => Promise<void>, failed: string) => {
    setBusy(true); setSaid(null);
    try { await what(); } catch (e) { setSaid({ bad: true, text: `${failed} ${errorText(e, "Check your connection and try again.")}` }); }
    setBusy(false);
  };
  // The path the server chose comes back with the refreshed entry; until then only "there is one" is known.
  const add = (from: "camera" | "gallery") => run(async () => {
    const file = await pickPicture(from);
    if (!file) return;
    if (onPick) return onPick(file);
    await set.mutateAsync({ tx: { id: of!.id, receiptPath: path }, file });
    setPath(null);
    setSaid({ bad: false, text: "Receipt saved. Open this entry again to see it." });
  }, "The receipt wasn't saved.");
  const remove = () => run(async () => {
    if (onPick) return onPick(null);
    await set.mutateAsync({ tx: { id: of!.id, receiptPath: path }, file: null });
    setPath(null);
    setSaid({ bad: false, text: "Receipt removed." });
  }, "The receipt wasn't removed.");
  const look = () => run(async () => setOpen(await toUri(await downloadReceipt(client, path!))), "Couldn't open the receipt.");
  const pdf = path?.endsWith(".pdf") || path?.endsWith(".heic");
  const done = said && !said.bad && !path;
  return (
    <View className="gap-s2">
      <T font="medium" className="text-small text-text2">Receipt</T>
      {picked && <T className="text-small">A picture is ready. It is sent when you save.</T>}
      {pdf && <T className="text-small text-text2">This receipt is a file the phone app can't show. Open it on the website.</T>}
      {!done && (
        <View className="flex-row flex-wrap gap-s2">
          {path && !pdf && <Button kind="outline" label="See receipt" disabled={busy} onPress={() => void look()} />}
          <Button kind={has ? "text" : "outline"} label={has ? "Take a new one" : "Take a photo"} disabled={busy} onPress={() => void add("camera")} />
          <Button kind="text" label="Choose a picture" disabled={busy} onPress={() => void add("gallery")} />
          {has && <Button kind="text" label="Remove receipt" disabled={busy} onPress={() => void remove()} />}
        </View>
      )}
      {busy && <T accessibilityLiveRegion="polite" className="text-small text-text2">One moment…</T>}
      {said && <T accessibilityRole={said.bad ? "alert" : undefined} accessibilityLiveRegion="polite" className={`text-small ${said.bad ? "text-danger" : "text-success"}`}>{said.text}</T>}
      {open && (
        <Modal animationType="fade" onRequestClose={() => setOpen(null)}>
          <View className="flex-1 bg-black pt-s6">
            <View className="items-end p-s2"><View className="rounded-full bg-white"><IconButton icon="close" label="Close receipt" onPress={() => setOpen(null)} /></View></View>
            <Image accessibilityLabel="Receipt" source={{ uri: open }} resizeMode="contain" style={{ flex: 1 }} />
          </View>
        </Modal>
      )}
    </View>
  );
}
