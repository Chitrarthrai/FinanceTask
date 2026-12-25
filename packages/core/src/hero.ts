import type { BudgetResult } from "./budget";
import { formatMoney, formatMoneyShort, type CurrencyCode } from "./money";

export type HeroState = "normal" | "warm" | "over" | "exhausted" | "setup";

export interface HeroView {
  state: HeroState;
  label: string;
  amount: string;
  detail: string;
  tip: string | null;
  /** Orb level, 0 to 1. */
  fill: number;
}

/** What the allowance hero says. Shared so web and mobile never word or round it differently. */
export function heroView(b: BudgetResult, currency: CurrencyCode): HeroView {
  const short = (m: number) => formatMoneyShort(m, currency);
  if (b.health === "unconfigured") {
    return {
      state: "setup",
      label: "Your allowance",
      amount: formatMoney(0, currency).replace(/[\d.,]+/, "—"),
      detail: "Finish setup to fill the orb",
      tip: "About 3 minutes",
      fill: 0,
    };
  }
  const left = b.daysRemaining === 1 ? "last day of the month" : `${b.daysRemaining} days left`;
  const detail = `${short(b.spentToday)} spent of ${short(b.dailyAllowance)} · ${left}`;

  if (b.poolRemaining <= 0) {
    const beyond = -b.poolRemaining - b.emergencyUsed;
    let tip = "Spending now comes from your emergency fund";
    if (b.overCommittedBy > 0) tip = `Fixed costs, estimates and savings are ${short(b.overCommittedBy)} more than your salary`;
    else if (beyond > 0) tip = `Emergency fund used up, and ${short(beyond)} more spent`;
    else if (b.emergencyUsed > 0) tip = `Drawing from emergency fund: ${short(b.emergencyUsed)} used`;
    return {
      state: "exhausted",
      label: "Left to spend today",
      amount: formatMoney(0, currency),
      detail: b.overCommittedBy > 0 ? "No pocket money in this budget" : "This month's pocket money is used up",
      tip,
      fill: 0,
    };
  }
  if (b.remainingToday < 0) {
    return {
      state: "over",
      label: "Over today's allowance",
      amount: `−${formatMoney(-b.remainingToday, currency)}`,
      detail,
      tip: b.daysRemaining > 1 ? `Tomorrow's allowance ${b.tomorrowAllowance > b.dailyAllowance ? "rises" : "drops"} to ${short(b.tomorrowAllowance)}` : null,
      fill: 0,
    };
  }
  const fill = b.dailyAllowance > 0 ? b.remainingToday / b.dailyAllowance : 0;
  return {
    state: fill < 0.25 ? "warm" : "normal",
    label: "Left to spend today",
    amount: formatMoney(b.remainingToday, currency),
    detail,
    tip:
      b.daysRemaining > 1 && b.tomorrowAllowance > b.dailyAllowance
        ? `Stop here and tomorrow rises to ${short(b.tomorrowAllowance)}`
        : null,
    fill,
  };
}
