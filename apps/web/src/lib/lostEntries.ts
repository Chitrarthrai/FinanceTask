import type { Frequency, LocalDate } from "@financetask/core";
import type { EntryType } from "../ui/entry";
import { any, useKept } from "./kept";

/** What was on the quick-add line when it was sent. */
export interface Typed { id: string; type: EntryType; method: string; date: LocalDate | undefined; amount: string; title: string; picked: string | null | undefined; every: Frequency | null }
/** An entry that is off the line but not known to be saved. `why` is missing for one that was never sent. */
export interface Lost { entry: Typed; why?: unknown }
const NONE: Lost[] = [];
/** They outlive the Transactions page, so going to another page doesn't lose them. */
export const useLostEntries = () => useKept<Lost[]>("addline.lost", NONE, any);
