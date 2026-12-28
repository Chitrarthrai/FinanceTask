import { useSaveProfile, type Profile } from "@financetask/api";
import { errorText, type CurrencyCode } from "@financetask/core";
import { useState } from "react";
import { View } from "react-native";
import { ACCENTS, setAccent, setTheme, THEMES, useAccent, useTheme } from "../lib/prefs";
import { Button, Card, Choice, Field, T } from "./kit";
import { applyTheme, useScheme } from "./theme";
import tokens from "@financetask/ui-tokens/tokens.json";

const CURRENCIES: Record<CurrencyCode, string> = { INR: "₹ Rupee", USD: "$ US dollar", EUR: "€ Euro", GBP: "£ Pound", JPY: "¥ Yen", AUD: "A$ Australian dollar" };
/** The database only takes names like Asia/Kolkata, UTC and GMT. */
const known = (zone: string) => { if (!/^(UTC|GMT)$|\//.test(zone)) return false; try { new Intl.DateTimeFormat("en", { timeZone: zone }); return true; } catch { return false; } };

const LOOKS = { system: "Like the phone", light: "Light", dark: "Dark", money: "Money" };

/** The look is for this phone. The rest follows the account, so the website changes too. */
export function PreferencesPart({ p }: { p: Profile }) {
  const save = useSaveProfile();
  const phone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [zone, setZone] = useState(p.timezone);
  const [wrong, setWrong] = useState(false);
  const setTo = (timezone: string) => { setZone(timezone); setWrong(!known(timezone)); if (known(timezone)) save.mutate({ timezone }); };
  const look = useTheme(), accent = useAccent(), scheme = useScheme();
  return (
    <>
      <Card className="gap-s3">
        <T font="medium" className="text-small text-text2">Theme</T>
        <Choice options={THEMES.map((value) => ({ value, label: LOOKS[value] }))} value={look} onChange={(t) => { setTheme(t); applyTheme(t); }} />
        <T className="text-caption text-text2">Money: dark, with a background that changes with how today is going.</T>
        <T font="medium" className="text-small text-text2">Accent</T>
        <Choice options={ACCENTS.map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1), dot: tokens.blends[value][scheme].primary }))} value={accent} onChange={setAccent} />
        <T className="text-caption text-text2">Both are for this phone only.</T>
      </Card>
      <Card className="gap-s3">
        <T font="medium" className="text-small text-text2">Week starts on</T>
        <Choice options={[{ value: "1", label: "Monday" }, { value: "0", label: "Sunday" }]} value={p.weekStart === 0 ? "0" : "1"} onChange={(v) => save.mutate({ weekStart: v === "0" ? 0 : 1 })} />
      </Card>
      <Card className="gap-s3">
        <T font="medium" className="text-small text-text2">Currency symbol</T>
        <Choice options={(Object.keys(CURRENCIES) as CurrencyCode[]).map((value) => ({ value, label: CURRENCIES[value] }))} value={p.currency as CurrencyCode} onChange={(currency) => save.mutate({ currency })} />
        <T className="text-caption text-text2">Only the symbol changes. Nothing is converted.</T>
      </Card>
      <Card className="gap-s3">
        <Field label="Time zone" autoCapitalize="none" autoCorrect={false} value={zone} onChangeText={(v) => { setZone(v); setWrong(false); }} error={wrong ? "Not a known time zone. Write it like Asia/Kolkata." : null} />
        <T className="text-caption text-text2">Decides when your day starts and ends.</T>
        <View className="flex-row flex-wrap gap-s2">
          {zone !== p.timezone && <Button label="Save time zone" disabled={save.isPending} onPress={() => setTo(zone.trim())} />}
          {phone && phone !== p.timezone && <Button kind="outline" label={`Use this phone's: ${phone}`} disabled={save.isPending} onPress={() => setTo(phone)} />}
        </View>
      </Card>
      {save.error && <T accessibilityRole="alert" className="text-small text-danger">{`Not saved. ${errorText(save.error, "Try again.")}`}</T>}
      {save.isSuccess && <T accessibilityLiveRegion="polite" className="text-small text-success">Saved.</T>}
    </>
  );
}
