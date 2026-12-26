import { z } from "zod";
import { isLocalDate } from "./dates";

/** Integer minor units (paise). */
const minor = z.number().int();
const nonNegMinor = minor.min(0);
const uuid = z.string().uuid();
const isoDateTime = z.string().datetime({ offset: true });

export const TransactionInputSchema = z.object({
  /** Chosen by the form, so trying a failed save again can never add a second copy. */
  id: uuid.optional(),
  type: z.enum(["expense", "income"]),
  amount: minor.positive(),
  title: z.string().trim().min(1).max(120),
  categoryId: uuid.nullable(),
  occurredAt: isoDateTime,
  paymentMethod: z.string().max(40).optional(),
  notes: z.string().max(500).optional(),
  receiptPath: z.string().optional(),
});
export type TransactionInput = z.infer<typeof TransactionInputSchema>;

const TaskFields = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().max(2000).optional(),
    status: z.enum(["todo", "in_progress", "done", "not_done"]),
    priority: z.enum(["low", "medium", "high", "urgent"]),
    dueAt: isoDateTime.nullable(),
    remindMinutesBefore: z
      .union([z.literal(0), z.literal(10), z.literal(60), z.literal(1440)])
      .nullable(),
    repeat: z.enum(["none", "daily", "weekly", "monthly", "yearly"]),
    categoryId: uuid.nullable(),
    tags: z.array(z.string().max(30)).max(10),
    notDoneReason: z.string().max(300).optional(),
  });
export const TaskTitleSchema = TaskFields.shape.title;
export const TaskInputSchema = TaskFields.superRefine((v, ctx) => {
    if (v.status === "not_done" && !v.notDoneReason?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["notDoneReason"],
        message: "notDoneReason is required when status is not_done",
      });
    }
    if (v.remindMinutesBefore !== null && v.dueAt === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["remindMinutesBefore"],
        message: "remindMinutesBefore requires dueAt",
      });
    }
    if (v.repeat !== "none" && v.dueAt === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["repeat"], message: "repeat requires dueAt" });
    }
  });
export type TaskInput = z.infer<typeof TaskInputSchema>;

const dayOfMonth = z.number().int().min(1).max(31);
const budgetLine = z.object({
  name: z.string().trim().min(1).max(80),
  amount: nonNegMinor,
  yearly: nonNegMinor.optional(),
  dueDay: dayOfMonth.optional(),
  dueMonth: z.number().int().min(1).max(12).optional(),
  categoryId: uuid.optional(),
});

const savings = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("percent"), value: z.number().finite().min(0).max(100) }),
  z.object({ mode: z.literal("amount"), value: nonNegMinor }),
]);

export const BudgetSettingsInputSchema = z.object({
  monthlySalary: nonNegMinor,
  fixed: z.array(budgetLine),
  variable: z.array(budgetLine),
  savings,
  emergencyFund: nonNegMinor,
  salaryDay: dayOfMonth.optional(),
});
export type BudgetSettingsInput = z.infer<typeof BudgetSettingsInputSchema>;

export const CategoryInputSchema = z.object({
  name: z.string().trim().min(1).max(40),
  kind: z.enum(["fixed", "variable", "pocket", "income"]),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  icon: z.string().nullish(),
  monthlyLimit: nonNegMinor.nullable(),
});
export type CategoryInput = z.infer<typeof CategoryInputSchema>;

/** zod schema for a LocalDate that reuses core's calendar validation. */
export const LocalDateSchema = z.string().refine(isLocalDate, "Invalid LocalDate");
