import { createElement, createContext, useContext, type ReactNode } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  addDays,
  budgetOn,
  fromLocalDateTime,
  planAfter,
  planTimeline,
  toLocalDate,
  type BudgetResult,
  type BudgetSettings,
  type BudgetSettingsInput,
  type BudgetVersion,
  type CategoryInput,
  type CurrencyCode,
  type Frequency,
  type LocalDate,
  type SpendEntry,
  type TaskInput,
  type TimelineDay,
  type TransactionInput,
} from "@financetask/core";
import type { ApiClient } from "./client";
import { ApiError } from "./errors";
import type { Category, Profile, Task, Transaction } from "./mappers";
import { fetchBudgetInputs, saveBudgetSettings } from "./queries/budget";
import { listAlerts, markAlertsRead, type LimitAlert } from "./queries/notifications";
import { downloadAvatar, saveAvatar, saveProfile, type ProfileInput } from "./queries/account";
import { replaceReceipt } from "./queries/receipts";
import { changeRepeat, listRepeats, startRepeat, stopRepeat, type Repeat, type RepeatChange } from "./queries/recurring";
import { fetchMonthNote, firstLogged, listYear, saveMonthNote } from "./queries/reports";
import { listNotes, saveNote, setNoteDeleted, sortNotes, type Note, type NoteInput } from "./queries/notes";
import { createTask, listTasks, listTasksDue, markNotDone, setTaskDeleted, updateTask, type TaskPatch } from "./queries/tasks";
import { countInCategory, createCategory, deleteCategory, updateCategory, type AfterDelete } from "./queries/categories";
import { decide, findTwins, listPayees, listWaiting, rememberPayee, undecide, type Payee, type Waiting } from "./queries/review";
import type { PhoneFile } from "./queries/files";
import { completeTask, fetchProfile, listCategories, listOpenTasks } from "./queries/home";
import {
  createTransaction,
  listTransactions,
  restoreTransaction,
  searchTransactions,
  type TransactionSearch,
  softDeleteTransaction,
  updateTransaction,
} from "./queries/transactions";

const ApiContext = createContext<ApiClient | null>(null);

export function ApiProvider({ client, children }: { client: ApiClient; children: ReactNode }) {
  return createElement(ApiContext.Provider, { value: client }, children);
}

export function useApiClient(): ApiClient {
  const c = useContext(ApiContext);
  if (!c) throw new Error("useApiClient must be used inside <ApiProvider>");
  return c;
}

const DEFAULT_TIME_ZONE = "Asia/Kolkata";

async function currentUser(client: ApiClient) {
  const { data, error } = await client.auth.getSession();
  if (error) throw new ApiError(error.message, { code: error.code, status: error.status });
  if (!data.session) throw new ApiError("Not signed in", { status: 401 });
  return data.session.user;
}
const currentUserId = async (client: ApiClient) => (await currentUser(client)).id;

export type BudgetData = BudgetResult & {
  currency: CurrencyCode;
  timezone: string;
  today: LocalDate;
  timeline: TimelineDay[];
  /** The newest budget, as the Settings form shows it. It may only count from tomorrow; `plan` says which counted when. */
  settings: BudgetSettings;
  plan: BudgetVersion[];
  /** This month's spends, so a screen can recompute the budget "as of" an earlier day. */
  spends: SpendEntry[];
};

/** Milliseconds until the day shown is over, so a screen left open moves on at midnight by itself. */
export function untilNextDay({ today, timezone }: Pick<BudgetData, "today" | "timezone">, now: Date): number {
  if (toLocalDate(now, timezone) !== today) return 60_000; // it is over: keep trying
  return Date.parse(fromLocalDateTime(addDays(today, 1), "00:00", timezone)) - now.getTime() + 1000;
}

export function useBudget(today?: LocalDate): UseQueryResult<BudgetData> {
  const client = useApiClient();
  return useQuery({
    queryKey: ["budget", today ?? "auto"],
    refetchInterval: ({ state }) => (!today && state.data ? untilNextDay(state.data, new Date()) : false),
    queryFn: async () => {
      const userId = await currentUserId(client);
      // "Today" depends on the profile's time zone, so when it isn't given it
      // takes one extra profile read first.
      const day = today ?? toLocalDate(new Date(), (await fetchProfile(client, userId)).timezone);
      const { settings, plan, spends, currency, timezone } = await fetchBudgetInputs(client, userId, day);
      return {
        ...budgetOn(plan, spends, day),
        currency,
        timezone,
        today: day,
        timeline: planTimeline(plan, spends, day),
        settings,
        plan,
        spends,
      };
    },
  });
}

export function useSaveBudget() {
  const client = useApiClient();
  const qc = useQueryClient();
  /** `alreadySpent`: pocket money that was gone before a first budget, started partway through a month. */
  return useMutation<void, Error, BudgetSettingsInput & { alreadySpent?: number }>({
    mutationFn: async ({ alreadySpent, ...input }) => saveBudgetSettings(client, await currentUserId(client), input, alreadySpent),
    onSuccess: (_, { alreadySpent, ...input }) => {
      // Show the saved budget at once: a slow or failed refetch must not bring the old numbers back after "Saved".
      qc.setQueriesData<BudgetData>({ queryKey: ["budget"] }, (d) => {
        if (!d) return d;
        const { plan } = planAfter(d.plan, input, d.today, alreadySpent);
        return { ...d, ...budgetOn(plan, d.spends, d.today), timeline: planTimeline(plan, d.spends, d.today), settings: input, plan };
      });
      void qc.invalidateQueries({ queryKey: ["budget"] });
      void qc.invalidateQueries({ queryKey: ["alerts"] });
    },
  });
}

export function useProfile(): UseQueryResult<Profile> {
  const client = useApiClient();
  return useQuery({
    queryKey: ["profile"],
    queryFn: async () => {
      const user = await currentUser(client);
      return { ...(await fetchProfile(client, user.id)), email: user.email ?? null };
    },
  });
}

export function useSaveProfile() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<void, Error, ProfileInput>({
    mutationFn: async (input) => saveProfile(client, await currentUserId(client), input),
    // The time zone and currency change what every screen shows.
    onSuccess: (_, v) => qc.invalidateQueries(v.timezone !== undefined || v.currency !== undefined ? undefined : { queryKey: ["profile"] }),
  });
}

/** Limits reached, newest first. Looks again every few minutes, since another device may have added the expense. */
export function useAlerts(): UseQueryResult<LimitAlert[]> {
  const client = useApiClient();
  return useQuery({ queryKey: ["alerts"], queryFn: () => listAlerts(client), refetchInterval: 5 * 60_000 });
}

export function useReadAlerts() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<void, Error, string[], { before: LimitAlert[] | undefined }>({
    mutationFn: (ids) => markAlertsRead(client, ids),
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: ["alerts"] });
      const before = qc.getQueryData<LimitAlert[]>(["alerts"]);
      qc.setQueryData<LimitAlert[]>(["alerts"], (list) => list?.map((a) => (ids.includes(a.id) ? { ...a, read: true } : a)));
      return { before };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(["alerts"], ctx?.before),
    onSettled: () => qc.invalidateQueries({ queryKey: ["alerts"] }),
  });
}

/** The profile photo itself. */
export function useAvatar(path: string | null | undefined): UseQueryResult<Blob> {
  const client = useApiClient();
  return useQuery({ queryKey: ["avatar", path], queryFn: () => downloadAvatar(client, path!), enabled: !!path, staleTime: Infinity });
}

/** A new photo, or null to go back to the letter. */
export function useSaveAvatar() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<void, Error, { old: string | null; photo: Blob | PhoneFile | null }>({
    mutationFn: async ({ old, photo }) => saveAvatar(client, await currentUserId(client), old, photo),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["profile"] }),
  });
}

type ReceiptOwner = Pick<Transaction, "id" | "receiptPath">;

/** Attaches, replaces (`file`) or removes (`null`) a receipt. Resolves false when only the old file couldn't be deleted. */
export function useSetReceipt() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<boolean, Error, { tx: ReceiptOwner; file: File | PhoneFile | null; signal?: AbortSignal }>({
    mutationFn: async ({ tx, file, signal }) => replaceReceipt(client, await currentUserId(client), tx, file, signal),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["transactions"] }),
  });
}

export function useRepeats(): UseQueryResult<Repeat[]> {
  const client = useApiClient();
  return useQuery({ queryKey: ["repeats"], queryFn: () => listRepeats(client) });
}

/** Pauses, resumes or changes a repeat (`change`), or stops it for good (`null`). */
export function useChangeRepeat() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<void, Error, { repeat: Repeat; change: RepeatChange | null; today: LocalDate }>({
    mutationFn: ({ repeat, change, today }) => (change ? changeRepeat(client, repeat, change) : stopRepeat(client, repeat, today)),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["repeats"] }); },
  });
}

/** Starts, restarts or changes how often a transaction repeats; `every: null` stops it. Safe to retry. */
export function useSetRepeat() {
  const client = useApiClient();
  const qc = useQueryClient();
  type Vars = { tx: Pick<Transaction, "id" | "recurringRuleId">; input: TransactionInput; date: LocalDate; today: LocalDate; every: Frequency | null };
  return useMutation<void, Error, Vars>({
    mutationFn: async ({ tx, input, date, today, every }) => {
      if (every) await startRepeat(client, await currentUserId(client), tx, input, date, today, every);
      else if (tx.recurringRuleId) await stopRepeat(client, { id: tx.recurringRuleId, anchorDate: date }, today);
    },
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ["repeats"] }), qc.invalidateQueries({ queryKey: ["transactions"] })]),
  });
}

export function useCategories(): UseQueryResult<Category[]> {
  const client = useApiClient();
  return useQuery({ queryKey: ["categories"], queryFn: () => listCategories(client) });
}

/** What waits to be approved, from every month. */
export function useWaiting(): UseQueryResult<Waiting[]> {
  const client = useApiClient();
  return useQuery({ queryKey: ["transactions", "waiting"], queryFn: () => listWaiting(client) });
}

/** Already added ones this could be a repeat of; `null` doesn't look. */
export function useTwins(of: Parameters<typeof findTwins>[1] | null): UseQueryResult<Transaction[]> {
  const client = useApiClient();
  return useQuery({ queryKey: ["transactions", "twins", of], queryFn: () => findTwins(client, of!), enabled: of !== null });
}

export function usePayees(): UseQueryResult<Payee[]> {
  const client = useApiClient();
  return useQuery({ queryKey: ["payees"], queryFn: () => listPayees(client) });
}

export type Decision =
  | { waiting: Waiting; input: TransactionInput | null; payee?: Payee }
  /** From a message read on this device: nothing is on the server yet. */
  | { waiting: null; input: TransactionInput & { id: string }; payee?: Payee };

/** Approves (`input`) or rejects (`null`). Says whether the name for a UPI ID was remembered too. */
export function useDecide() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<{ remembered: boolean }, Error, Decision>({
    mutationFn: async ({ waiting, input, payee }) => {
      if (waiting) await decide(client, waiting.id, input);
      else await createTransaction(client, input, "shared_sms");
      if (!payee) return { remembered: false };
      // The money is in by now: a name that can't be kept is no reason to call it failed.
      return rememberPayee(client, await currentUserId(client), payee).then(() => ({ remembered: true }), () => ({ remembered: false }));
    },
    onSuccess: (_, { waiting }) => {
      if (waiting) qc.setQueryData<Waiting[]>(["transactions", "waiting"], (list) => list?.filter((t) => t.id !== waiting.id));
      for (const key of ["transactions", "budget", "payees", "alerts"]) void qc.invalidateQueries({ queryKey: [key] });
    },
  });
}

export function useUndecide() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<void, Error, Waiting>({
    mutationFn: (was) => undecide(client, was),
    onSuccess: () => { for (const key of ["transactions", "budget", "alerts"]) void qc.invalidateQueries({ queryKey: [key] }); },
  });
}

/** Adds a category, or saves one that exists. A new group or limit changes the budget too. */
export function useSaveCategory() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<Category, Error, { id?: string; input: CategoryInput }>({
    mutationFn: async ({ id, input }) => (id ? updateCategory(client, id, input) : createCategory(client, await currentUserId(client), input)),
    onSuccess: (saved) => {
      qc.setQueryData<Category[]>(["categories"], (list) => list && [...list.filter((c) => c.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name)));
      void qc.invalidateQueries({ queryKey: ["categories"] });
      void qc.invalidateQueries({ queryKey: ["budget"] });
      void qc.invalidateQueries({ queryKey: ["alerts"] });
    },
  });
}

/** How many transactions of any month are in it; `null` doesn't ask. */
export function useCategoryCount(id: string | null): UseQueryResult<number> {
  const client = useApiClient();
  return useQuery({ queryKey: ["transactions", "count", id], queryFn: () => countInCategory(client, id!), enabled: id !== null, staleTime: 0 });
}

export function useDeleteCategory() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<number, Error, { id: string; then: AfterDelete }>({
    mutationFn: ({ id, then }) => deleteCategory(client, id, then),
    onSuccess: (_, { id }) => {
      qc.setQueryData<Category[]>(["categories"], (list) => list?.filter((c) => c.id !== id));
      // Not awaited: the deletion is done, however slow the lists are to follow.
      for (const key of ["categories", "transactions", "budget", "tasks", "repeats", "alerts"]) void qc.invalidateQueries({ queryKey: [key] });
    },
  });
}

export function useOpenTasks(limit: number): UseQueryResult<Task[]> {
  const client = useApiClient();
  return useQuery({ queryKey: ["tasks", "open", limit], queryFn: () => listOpenTasks(client, limit) });
}

export function useCompleteTask() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<void, Error, string>({
    mutationFn: (id) => completeTask(client, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
  });
}

export function useTasks(): UseQueryResult<Task[]> {
  const client = useApiClient();
  return useQuery({ queryKey: ["tasks", "all"], queryFn: () => listTasks(client) });
}

/** What is due from `from` to `to` (instants); `null` doesn't load. */
export function useTasksDue(range: { from: string; to: string } | null): UseQueryResult<Task[]> {
  const client = useApiClient();
  return useQuery({ queryKey: ["tasks", "due", range?.from, range?.to], queryFn: () => listTasksDue(client, range!.from, range!.to), enabled: range !== null });
}

export function useCreateTask() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<Task, Error, { id: string; input: TaskInput }>({
    mutationFn: async ({ id, input }) => createTask(client, await currentUserId(client), id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
  });
}

/** Shows the change at once, and takes it back when the server refuses. */
export function useUpdateTask() {
  const client = useApiClient();
  const qc = useQueryClient();
  type Before = [readonly unknown[], Task[] | undefined][];
  return useMutation<Task, Error, { id: string; patch: TaskPatch }, { before: Before }>({
    mutationFn: ({ id, patch }) => updateTask(client, id, patch),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: ["tasks"] });
      const before = qc.getQueriesData<Task[]>({ queryKey: ["tasks"] });
      qc.setQueriesData<Task[]>({ queryKey: ["tasks"] }, (list) => list?.map((t) => (t.id === id ? { ...t, ...patch } as Task : t)));
      return { before };
    },
    onError: (_e, _v, ctx) => ctx?.before.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
  });
}

export function useNotDone() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<void, Error, { task: Task; reason: string; newDue: string | null }>({
    mutationFn: async ({ task, reason, newDue }) => markNotDone(client, await currentUserId(client), task, reason, newDue),
    onSettled: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
  });
}

/** Deletes a task, or brings it back. */
export function useDeleteTask() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<void, Error, { id: string; deleted: boolean }>({
    mutationFn: ({ id, deleted }) => setTaskDeleted(client, id, deleted),
    onSuccess: (_, { id, deleted }) => {
      if (deleted) qc.setQueriesData<Task[]>({ queryKey: ["tasks"] }, (list) => list?.filter((t) => t.id !== id));
      return qc.invalidateQueries({ queryKey: ["tasks"] });
    },
  });
}

export function useTransactions(month: string): UseQueryResult<Transaction[]> {
  const client = useApiClient();
  return useQuery({
    queryKey: ["transactions", month],
    queryFn: () => listTransactions(client, month),
  });
}

/** Everything logged in a year. */
export function useYear(year: string | null): UseQueryResult<Transaction[]> {
  const client = useApiClient();
  // Under "transactions", so an edit or a delete refreshes it too.
  return useQuery({ queryKey: ["transactions", "year", year], queryFn: () => listYear(client, year!), enabled: year !== null });
}

/** The day of the first thing ever logged: there is nothing to look back at before it. */
export function useFirstLogged(): UseQueryResult<LocalDate | null> {
  const client = useApiClient();
  return useQuery({ queryKey: ["first-logged"], queryFn: () => firstLogged(client) });
}

export function useNotes(): UseQueryResult<Note[]> {
  const client = useApiClient();
  return useQuery({ queryKey: ["notes"], queryFn: () => listNotes(client) });
}

export function useSaveNote() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<Note, Error, NoteInput>({
    mutationFn: async (n) => saveNote(client, await currentUserId(client), n),
    onSuccess: (n) => qc.setQueryData<Note[]>(["notes"], (list) => list && sortNotes([n, ...list.filter((x) => x.id !== n.id)])),
  });
}

/** Also brings one back. */
export function useDeleteNote() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<void, Error, { id: string; deleted: boolean }>({
    mutationFn: ({ id, deleted }) => setNoteDeleted(client, id, deleted),
    onSuccess: (_, { id, deleted }) => {
      if (deleted) qc.setQueryData<Note[]>(["notes"], (list) => list?.filter((n) => n.id !== id));
      return qc.invalidateQueries({ queryKey: ["notes"] });
    },
  });
}

export function useMonthNote(month: string): UseQueryResult<string> {
  const client = useApiClient();
  return useQuery({ queryKey: ["month-note", month], queryFn: () => fetchMonthNote(client, month) });
}

export function useSaveMonthNote() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<void, Error, { month: string; body: string }>({
    mutationFn: async ({ month, body }) => saveMonthNote(client, await currentUserId(client), month, body),
    onSuccess: (_, { month, body }) => qc.setQueryData(["month-note", month], body.trim()),
  });
}

/** Looks through every month; `null` doesn't search. */
export function useSearchTransactions(search: TransactionSearch | null): UseQueryResult<Transaction[]> {
  const client = useApiClient();
  // Under "transactions", so an edit or a delete refreshes it too.
  return useQuery({ queryKey: ["transactions", "search", search], queryFn: () => searchTransactions(client, search!), enabled: search !== null });
}

type Snapshot = { month: string; prev: Transaction[] | undefined; temp?: string };

/**
 * Optimistic create. The target month is `toLocalDate(occurredAt, timeZone).slice(0, 7)`;
 * the hook takes `timeZone` as an option (default Asia/Kolkata, the profile default)
 * because the profile is not otherwise known here.
 */
export function useCreateTransaction(opts: { timeZone?: string; source?: "ai" } = {}) {
  const client = useApiClient();
  const qc = useQueryClient();
  const tz = opts.timeZone ?? DEFAULT_TIME_ZONE;
  return useMutation<Transaction, Error, TransactionInput, Snapshot>({
    mutationFn: (input) => createTransaction(client, input, opts.source),
    onMutate: async (input) => {
      const localDate = toLocalDate(new Date(input.occurredAt), tz);
      const month = localDate.slice(0, 7);
      await qc.cancelQueries({ queryKey: ["transactions", month] });
      const prev = qc.getQueryData<Transaction[]>(["transactions", month]);
      // Never seed a month that isn't loaded: setQueryData(key, undefined) is a
      // no-op, so a rejected save could not be rolled back.
      if (!prev) return { month, prev };
      const temp: Transaction = {
        id: `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        type: input.type,
        amount: input.amount,
        title: input.title,
        categoryId: input.categoryId,
        occurredAt: input.occurredAt,
        localDate,
        source: opts.source ?? "manual",
        reviewStatus: "approved",
        paymentMethod: input.paymentMethod ?? null,
        notes: input.notes ?? null,
        receiptPath: input.receiptPath ?? null,
        recurringRuleId: null,
      };
      qc.setQueryData<Transaction[]>(["transactions", month], [temp, ...prev.filter((t) => t.id !== input.id)]); // sent again after a lost answer, it may be listed already
      return { month, prev, temp: temp.id };
    },
    // The saved row takes its place now, in case loading the list again fails.
    onSuccess: (tx, _v, ctx) => {
      if (ctx?.temp) qc.setQueryData<Transaction[]>(["transactions", ctx.month], (list) => list?.map((t) => (t.id === ctx.temp ? tx : t)));
    },
    onError: (_e, _v, ctx) => {
      if (ctx) qc.setQueryData(["transactions", ctx.month], ctx.prev);
    },
    onSettled: (_d, _e, _v, ctx) => {
      void qc.invalidateQueries({ queryKey: ["budget"] });
      void qc.invalidateQueries({ queryKey: ["alerts"] });
      if (ctx) void qc.invalidateQueries({ queryKey: ["transactions", ctx.month] });
    },
  });
}

/** Optimistic soft delete; the caller supplies the month list the row belongs to. */
export function useDeleteTransaction() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<void, Error, { id: string; month: string }, Snapshot>({
    mutationFn: ({ id }) => softDeleteTransaction(client, id),
    onMutate: async ({ id, month }) => {
      await qc.cancelQueries({ queryKey: ["transactions", month] });
      const prev = qc.getQueryData<Transaction[]>(["transactions", month]);
      if (prev) qc.setQueryData(["transactions", month], prev.filter((t) => t.id !== id));
      return { month, prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx) qc.setQueryData(["transactions", ctx.month], ctx.prev);
    },
    onSettled: (_d, _e, v) => {
      void qc.invalidateQueries({ queryKey: ["budget"] });
      void qc.invalidateQueries({ queryKey: ["alerts"] });
      void qc.invalidateQueries({ queryKey: ["transactions", v.month] });
    },
  });
}

/** Not optimistic: an edit can move a row to another month, so the lists are refetched instead. */
export function useUpdateTransaction() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<Transaction, Error, { id: string; input: TransactionInput }>({
    mutationFn: ({ id, input }) => updateTransaction(client, id, input),
    onSuccess: () => refetchMoney(qc),
  });
}

/** Undo for a delete. */
export function useRestoreTransaction() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<void, Error, string>({
    mutationFn: (id) => restoreTransaction(client, id),
    onSuccess: () => refetchMoney(qc),
  });
}

const refetchMoney = (qc: ReturnType<typeof useQueryClient>) =>
  Promise.all([
    qc.invalidateQueries({ queryKey: ["budget"] }),
    qc.invalidateQueries({ queryKey: ["transactions"] }),
    qc.invalidateQueries({ queryKey: ["alerts"] }),
  ]);
