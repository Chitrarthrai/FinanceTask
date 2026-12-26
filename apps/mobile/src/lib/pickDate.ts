import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import type { LocalDate } from "@financetask/core";

const two = (n: number) => String(n).padStart(2, "0");

/** The phone's own calendar and clock. They only give back what is written on them, so the phone's time zone doesn't matter. Null when closed. */
export const pickDate = (from: LocalDate, max?: LocalDate, min?: LocalDate) => new Promise<LocalDate | null>((resolve) => {
  const at = (d: LocalDate) => { const [y, m, day] = d.split("-").map(Number); return new Date(y, m - 1, day, 12); };
  DateTimePickerAndroid.open({ mode: "date", value: at(from), maximumDate: max ? at(max) : undefined, minimumDate: min ? at(min) : undefined, onChange: (e, d) => resolve(e.type === "set" && d ? `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` : null) });
});
export const pickTime = (from: string) => new Promise<string | null>((resolve) => {
  const [h, m] = from.split(":").map(Number), value = new Date();
  value.setHours(h, m, 0, 0);
  DateTimePickerAndroid.open({ mode: "time", value, onChange: (e, d) => resolve(e.type === "set" && d ? `${two(d.getHours())}:${two(d.getMinutes())}` : null) });
});
