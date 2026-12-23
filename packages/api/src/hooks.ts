import { createElement, createContext, useContext, type ReactNode } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  addDays,
  computeBudget,
  fromLocalDateTime,
  monthTimeline,
  toLocalDate,
  type BudgetResult,
  type BudgetSettings,
  type BudgetSettingsInput,
  type CurrencyCode,
  type LocalDate,
  type SpendEntry,
  type TimelineDay,
  type TransactionInput,
} from "@financetask/core";
import type { ApiClient } from "./client";
import { ApiError } from "./errors";
import type { Category, Profile, Task, Transaction } from "./mappers";
import { fetchBudgetInputs, saveBudgetSettings } from "./queries/budget";
import { saveProfile, type ProfileInput } from "./queries/account";
import { replaceReceipt } from "./queries/receipts";
import { listRepeats, startMonthly, stopRepeat, type Repeat } from "./queries/recurring";
import { completeTask, fetchProfile, listCategories, listOpenTasks } from "./queries/home";
import {
  createTransaction,
  listTransactions,
  restoreTransaction,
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
  settings: BudgetSettings;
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
      const { settings, spends, currency, timezone } = await fetchBudgetInputs(client, userId, day);
      return {
        ...computeBudget(settings, spends, day),
        currency,
        timezone,
        today: day,
        timeline: monthTimeline(settings, spends, day),
        settings,
        spends,
      };
    },
  });
}

export function useSaveBudget() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<void, Error, BudgetSettingsInput>({
    mutationFn: async (input) => saveBudgetSettings(client, await currentUserId(client), input),
    onSuccess: (_, input) => {
      // Show the saved budget at once: a slow or failed refetch must not bring the old numbers back after "Saved".
      qc.setQueriesData<BudgetData>({ queryKey: ["budget"] }, (d) => d && { ...d, ...computeBudget(input, d.spends, d.today), timeline: monthTimeline(input, d.spends, d.today), settings: input });
      void qc.invalidateQueries({ queryKey: ["budget"] });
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
    onSuccess: () => qc.invalidateQueries(),
  });
}

type ReceiptOwner = Pick<Transaction, "id" | "receiptPath">;

/** Attaches, replaces (`file`) or removes (`null`) a receipt. Resolves false when only the old file couldn't be deleted. */
export function useSetReceipt() {
  const client = useApiClient();
  const qc = useQueryClient();
  return useMutation<boolean, Error, { tx: ReceiptOwner; file: File | null; signal?: AbortSignal }>({
    mutationFn: async ({ tx, file, signal }) => replaceReceipt(client, await currentUserId(client), tx, file, signal),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["transactions"] }),
  });
}

export function useRepeats(): UseQueryResult<Repeat[]> {
  const client = useApiClient();
  return useQuery({ queryKey: ["repeats"], queryFn: () => listRepeats(client) });
}

/** Starts (or restarts) a transaction's monthly repeat; `on: false` pauses it. Safe to retry. */
export function useSetRepeat() {
  const client = useApiClient();
  const qc = useQueryClient();
  type Vars = { tx: Pick<Transaction, "id" | "recurringRuleId">; input: TransactionInput; date: LocalDate; today: LocalDate; on: boolean };
  return useMutation<void, Error, Vars>({
    mutationFn: async ({ tx, input, date, today, on }) => {
      if (on) await startMonthly(client, await currentUserId(client), tx, input, date, today);
      else if (tx.recurringRuleId) await stopRepeat(client, tx.recurringRuleId);
    },
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ["repeats"] }), qc.invalidateQueries({ queryKey: ["transactions"] })]),
  });
}

export function useCategories(): UseQueryResult<Category[]> {
  const client = useApiClient();
  return useQuery({ queryKey: ["categories"], queryFn: () => listCategories(client) });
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

export function useTransactions(month: string): UseQueryResult<Transaction[]> {
  const client = useApiClient();
  return useQuery({
    queryKey: ["transactions", month],
    queryFn: () => listTransactions(client, month),
  });
}

type Snapshot = { month: string; prev: Transaction[] | undefined };

/**
 * Optimistic create. The target month is `toLocalDate(occurredAt, timeZone).slice(0, 7)`;
 * the hook takes `timeZone` as an option (default Asia/Kolkata, the profile default)
 * because the profile is not otherwise known here.
 */
export function useCreateTransaction(opts: { timeZone?: string } = {}) {
  const client = useApiClient();
  const qc = useQueryClient();
  const tz = opts.timeZone ?? DEFAULT_TIME_ZONE;
  return useMutation<Transaction, Error, TransactionInput, Snapshot>({
    mutationFn: (input) => createTransaction(client, input),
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
        source: "manual",
        reviewStatus: "approved",
        paymentMethod: input.paymentMethod ?? null,
        notes: input.notes ?? null,
        receiptPath: input.receiptPath ?? null,
        recurringRuleId: null,
      };
      qc.setQueryData<Transaction[]>(["transactions", month], [temp, ...prev]);
      return { month, prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx) qc.setQueryData(["transactions", ctx.month], ctx.prev);
    },
    onSettled: (_d, _e, _v, ctx) => {
      void qc.invalidateQueries({ queryKey: ["budget"] });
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
  ]);
