import { createElement, createContext, useContext, type ReactNode } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  computeBudget,
  toLocalDate,
  type BudgetResult,
  type CurrencyCode,
  type LocalDate,
  type TransactionInput,
} from "@financetask/core";
import type { ApiClient } from "./client";
import { ApiError } from "./errors";
import type { Transaction } from "./mappers";
import { fetchBudgetInputs } from "./queries/budget";
import {
  createTransaction,
  listTransactions,
  softDeleteTransaction,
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

export function useBudget(today?: LocalDate): UseQueryResult<BudgetResult & { currency: CurrencyCode }> {
  const client = useApiClient();
  return useQuery({
    queryKey: ["budget", today ?? "auto"],
    queryFn: async () => {
      const { data, error } = await client.auth.getSession();
      if (error) throw new ApiError(error.message, { code: error.code, status: error.status });
      if (!data.session) throw new ApiError("Not signed in", { status: 401 });
      const userId = data.session.user.id;
      // "Today" depends on the profile's time zone, so when it isn't given it
      // takes one extra profile read first.
      let day = today;
      if (!day) {
        const p = await client.from("profiles").select("timezone").eq("id", userId).single();
        if (p.error) throw new ApiError(p.error.message, { code: p.error.code, status: p.status });
        day = toLocalDate(new Date(), p.data.timezone);
      }
      const inputs = await fetchBudgetInputs(client, userId, day);
      return { ...computeBudget(inputs.settings, inputs.spends, day), currency: inputs.currency };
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
