import { useAvatar, useSaveAvatar, type Profile } from "@financetask/api";
import { errorText } from "@financetask/core";
import { useEffect, useState } from "react";
import { Image, View } from "react-native";
import { pickPicture, toUri } from "../lib/picture";
import { Button, T } from "./kit";

export function Avatar({ path, letter }: { path: string | null; letter: string }) {
  const { data } = useAvatar(path);
  const [shown, setShown] = useState<{ of: Blob; uri: string } | null>(null);
  useEffect(() => {
    if (!data) return;
    let here = true;
    toUri(data).then((uri) => { if (here) setShown({ of: data, uri }); }, () => undefined);
    return () => { here = false; };
  }, [data]);
  if (path && shown && shown.of === data) return <Image accessibilityLabel="Your photo" source={{ uri: shown.uri }} style={{ width: 56, height: 56, borderRadius: 28 }} />;
  return <View importantForAccessibility="no-hide-descendants" className="h-[56px] w-[56px] items-center justify-center rounded-full bg-primary/15"><T font="display" className="text-h2 text-text">{letter}</T></View>;
}

/** Takes, chooses or removes the photo. It is cut to a square on the phone before it is sent. */
export function PhotoButtons({ p }: { p: Profile }) {
  const save = useSaveAvatar();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const change = async (get: () => ReturnType<typeof pickPicture>, remove = false) => {
    setBusy(true); setError(null);
    try {
      const photo = await get();
      if (photo || remove) await save.mutateAsync({ old: p.avatarPath, photo });
    } catch (e) { setError(`Not saved. ${errorText(e, "Try again.")}`); }
    setBusy(false);
  };
  if (p.isDemo) return <T className="text-small text-text2">Photos are off in the demo: everyone trying it would see yours.</T>;
  return (
    <View className="gap-s2">
      <View className="flex-row flex-wrap gap-s2">
        <Button kind="outline" label={busy ? "One moment…" : "Choose a photo"} disabled={busy} onPress={() => void change(() => pickPicture("gallery", true))} />
        <Button kind="text" label="Take one" disabled={busy} onPress={() => void change(() => pickPicture("camera", true))} />
        {p.avatarPath && <Button kind="text" label="Remove photo" disabled={busy} onPress={() => void change(async () => null, true)} />}
      </View>
      {error && <T accessibilityRole="alert" className="text-small text-danger">{error}</T>}
    </View>
  );
}
