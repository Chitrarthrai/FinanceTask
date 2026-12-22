import { expect, it } from "vitest";
import { paletteSlot } from "./palette";
import { paymentLabel } from "./payment";

it("labels stored payment methods and keeps unknown text", () => {
  expect(["upi", "Cash", "bank_transfer", "Paytm", null].map(paymentLabel)).toEqual(["UPI", "Cash", "Bank transfer", "Paytm", null]);
});
it("maps seeded category colours to palette slots and leaves custom colours alone", () => {
  expect(["#F97316", "#64748b", null, "#123456"].map(paletteSlot)).toEqual([1, 8, 8, null]);
});
