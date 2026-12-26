import { describe, expect, it } from "vitest";
import { isUpiId, methodIn, parseBankSms, tidyMerchant } from "./sms";

describe("parseBankSms: audit M-03 formats", () => {
  it("debit that later says 'credited to <vpa>' stays an expense", () => {
    const r = parseBankSms(
      "Rs.500.00 debited from A/c XX1234 on 21-12-26 and credited to swiggy@axl UPI Ref 600000000001.",
    );
    expect(r).toEqual({
      type: "expense",
      amount: 50000,
      merchant: "swiggy@axl",
      occurredOn: "2026-12-21",
      confidence: "high",
    });
  });

  it("'; AMAZON credited' does not flip a debit", () => {
    const r = parseBankSms("ICICI Bank Acct XX1234 debited for Rs 1,250.00 on 21-Dec-26; AMAZON credited. UPI:600000000002");
    expect(r).toMatchObject({ type: "expense", amount: 125000, merchant: "AMAZON", occurredOn: "2026-12-21" });
  });

  it("skips the balance that comes before the amount", () => {
    const r = parseBankSms("Avl Bal Rs.10,000. Rs.2,000 credited to A/c XX1234");
    expect(r).toMatchObject({ type: "income", amount: 200000 });
  });

  it("skips the balance that comes before 'Txn amt'", () => {
    const r = parseBankSms("A/c XX1234 debited. Avl bal Rs.5,000.00. Txn amt Rs.120");
    expect(r).toMatchObject({ type: "expense", amount: 12000 });
  });

  it("refund is income", () => {
    const r = parseBankSms("Refund of Rs.300 received from Flipkart");
    expect(r).toMatchObject({ type: "income", amount: 30000, merchant: "Flipkart" });
  });

  it("OTP message is null", () => {
    expect(parseBankSms("OTP 123456 for txn of Rs.999 at AMAZON. Do not share this OTP with anyone.")).toBeNull();
  });

  it("rupee sign amount", () => {
    const r = parseBankSms("₹750.00 debited from A/c XX1234 at UBER");
    expect(r).toMatchObject({ type: "expense", amount: 75000, merchant: "UBER", occurredOn: null, confidence: "low" });
  });

  it("dd-MMM-yy date", () => {
    const r = parseBankSms("Rs.450.00 debited from A/c XX1234 on 03-AUG-26 at SWIGGY VPA swiggy@icici. Avail Bal: Rs.12,450.00.");
    expect(r).toEqual({
      type: "expense",
      amount: 45000,
      merchant: "SWIGGY",
      occurredOn: "2026-08-03",
      confidence: "high",
    });
  });
});

describe("parseBankSms: old mock-feed messages", () => {
  it("INR fuel debit", () => {
    const r = parseBankSms("INR 1,200.00 debited for Fuel at SHELL PETROL PUMP on 03-AUG-26. Ref: 987654.");
    expect(r).toMatchObject({ type: "expense", amount: 120000, merchant: "SHELL PETROL PUMP", occurredOn: "2026-08-03" });
  });

  it("salary credit", () => {
    const r = parseBankSms("Rs.35,000.00 credited to A/C **5678 on 01-AUG-26 by SALARY CREDIT - ACME CORP.");
    expect(r).toMatchObject({ type: "income", amount: 3500000, merchant: "SALARY CREDIT - ACME CORP", occurredOn: "2026-08-01" });
  });

  it("swiggy alert", () => {
    const r = parseBankSms("ALERT: Rs.450.00 debited from A/C **1234 on 03-AUG-26 at SWIGGY VPA swiggy@icici. Avail Bal: Rs.12,450.00.");
    expect(r).toMatchObject({ type: "expense", amount: 45000, merchant: "SWIGGY" });
  });
});

describe("parseBankSms: dates", () => {
  it("dd/mm/yy and dd-Mon-yyyy and 21Dec26", () => {
    expect(parseBankSms("Rs.10 debited at X on 21/12/26")?.occurredOn).toBe("2026-12-21");
    expect(parseBankSms("Rs.10 debited at X on 21-Dec-2026")?.occurredOn).toBe("2026-12-21");
    expect(parseBankSms("Rs.10 debited at X on 21Dec26")?.occurredOn).toBe("2026-12-21");
  });

  it("impossible date gives null, low confidence", () => {
    const r = parseBankSms("Rs.10 debited at SHOP on 30-02-26");
    expect(r).toMatchObject({ occurredOn: null, confidence: "low", merchant: "SHOP" });
  });
});

describe("parseBankSms: non-transactions and edge cases", () => {
  it("returns null for OTP-only, cashback offer, balance-only, due reminder, empty", () => {
    expect(parseBankSms("123456 is your OTP. Do not share it.")).toBeNull();
    expect(parseBankSms("Get Rs 500 cashback on your next recharge! Offer valid till 31-12-26.")).toBeNull();
    expect(parseBankSms("Your A/c XX1234 Avl Bal is Rs.5,000.00")).toBeNull();
    expect(parseBankSms("Your credit card bill of Rs.5,000 is due on 25-12-26. Ignore if already paid.")).toBeNull();
    expect(parseBankSms("")).toBeNull();
  });

  it("returns null when a verb exists but there is no amount", () => {
    expect(parseBankSms("Your account was debited today")).toBeNull();
  });

  it("a verb inside another word does not count", () => {
    expect(parseBankSms("Unpaid consent Rs.100 pending")).toBeNull();
  });

  it("missing merchant lowers confidence", () => {
    const r = parseBankSms("Rs.99 debited from A/c XX1234 on 21-12-26");
    expect(r).toMatchObject({ amount: 9900, merchant: null, confidence: "low" });
  });
});

describe("parseBankSms: review fixes", () => {
  it("future or scheduled debits are null", () => {
    expect(parseBankSms("Your EMI of Rs.5,000 will be debited from A/c XX1234 on 05-01-27 towards HOME LOAN.")).toBeNull();
    expect(parseBankSms("Rs.999 is scheduled to be debited via auto-debit mandate on 05-01-27 from A/c XX1234")).toBeNull();
    expect(parseBankSms("Rs.250 to be debited on 02-01-27 for Netflix. Auto-debit scheduled.")).toBeNull();
    expect(parseBankSms("Rs.250 will be deducted from your A/c on 02-01-27")).toBeNull();
    expect(parseBankSms("Your A/c XX1234 is due for debit of Rs.250 on 02-01-27")).toBeNull();
  });

  it("boilerplate 'to block' is never a merchant", () => {
    const r = parseBankSms("Rs.500.00 debited from A/c XX1234 on 21-12-26 UPI Ref 600000000001. Not you? Call 18002586161 to block");
    expect(r).toMatchObject({ type: "expense", amount: 50000, merchant: null, confidence: "low" });
    const r2 = parseBankSms("Rs.500.00 debited from A/c XX1234 on 21-12-26. If not done by you, SMS BLOCK 1234 to 9999999999");
    expect(r2?.merchant).toBeNull();
  });

  it("a time is never a merchant", () => {
    const r = parseBankSms("Rs.500.00 debited from A/c XX1234 on 21-12-26 at 10:30 AM. Ref 1");
    expect(r).toMatchObject({ merchant: null, confidence: "low" });
  });

  it("bare 'to' still accepts a name or VPA", () => {
    expect(parseBankSms("Sent Rs.200 from A/c XX1234 to RAMESH on 21-12-26")?.merchant).toBe("RAMESH");
    expect(parseBankSms("Paid Rs.200 to shop@okaxis on 21-12-26")?.merchant).toBe("shop@okaxis");
  });
});

describe("what a message says besides the amount", () => {
  it("writes a name in capitals normally, and keeps a spelling used before", () => {
    expect(tidyMerchant("BIGBASKET")).toBe("Bigbasket");
    expect(tidyMerchant("BIGBASKET", ["Uber", "BigBasket"])).toBe("BigBasket");
    expect(tidyMerchant("CAFE COFFEE-DAY")).toBe("Cafe Coffee-Day");
    expect(tidyMerchant("Swiggy")).toBe("Swiggy");
  });
  it("tells a UPI ID from a name", () => expect(["swiggy@icici", "Swiggy", "a b@c", "paytmqr28@paytm"].map(isUpiId)).toEqual([true, false, false, true]));
  it("how it was paid", () => expect(["debited to VPA a@icici", "spent on Card XX44 at X", "Rs 500 withdrawn at ATM", "NEFT credited", "hello"].map(methodIn)).toEqual(["upi", "card", "cash", "bank_transfer", null]));
});

describe("shapes banks really send", () => {
  const today = "2026-12-21";
  it("“to VPA” is not part of the name, and a date without a year is the last such day", () => {
    const sms = "HDFC Bank: Rs 450.00 debited from a/c **1234 on 03-Dec to VPA swiggy@icici.";
    expect(parseBankSms(sms, today)).toEqual({ type: "expense", amount: 45000, merchant: "swiggy@icici", occurredOn: "2026-12-03", confidence: "high" });
    expect(parseBankSms(sms.replace("03-Dec", "28-Dec"), today)?.occurredOn).toBe("2025-12-28");
    expect(parseBankSms(sms.replace("03-Dec", "31 Nov"), today)?.occurredOn).toBeNull();
    expect(parseBankSms(sms)?.occurredOn).toBeNull(); // without knowing today there is nothing to go by
  });
  it("“To NAME On date”, over several lines", () => {
    expect(parseBankSms("Sent Rs.60.00\nFrom HDFC Bank A/C x1234\nTo CHAI STALL\nOn 21/12/26\nRef 123456\nNot You?\nCall 18002586161", today)).toMatchObject({ merchant: "CHAI STALL", occurredOn: "2026-12-21", amount: 6000 });
  });
  it("money sent to an account number has no name", () => {
    expect(parseBankSms("Rs 500 debited from A/c XX11 to A/c XX22 on 21-12-26", today)?.merchant).toBeNull();
  });
});

describe("messages the user check found", () => {
  const read = (t: string) => { const p = parseBankSms(t, "2026-12-26"); return p && [p.type, p.amount, p.merchant, p.occurredOn]; };
  it("reads the name and nothing around it", () => {
    expect(read("Dear Customer, Rs.1500.00 credited to A/c XX1234 on 24-12-26 from VPA riya@okaxis (UPI Ref No 635912345678)-HDFC Bank")).toEqual(["income", 150000, "riya@okaxis", "2026-12-24"]);
    expect(read("Refund of Rs 499.00 from MYNTRA credited to your HDFC Bank A/c XX1234 on 18-12-26.")).toEqual(["income", 49900, "MYNTRA", "2026-12-18"]);
    expect(read("Rs.2000 withdrawn at ATM SBI KORAMANGALA from A/c XX1234 on 22-12-26. Avl Bal Rs.9,000.00")).toEqual(["expense", 200000, "ATM SBI KORAMANGALA", "2026-12-22"]);
    expect(read("INR 1,299.00 spent using ICICI Bank Card XX9001 on 21-Dec-26 on AMAZON PAY IN. Avl Limit: INR 1,45,201.00. If not you, call 1800 2662")).toEqual(["expense", 129900, "AMAZON PAY IN", "2026-12-21"]);
    expect(read("INR 2,450.50 debited\nA/c no. XX4321\n20-12-26, 19:22:11\nUPI/P2M/635412345678/MYNTRA DESIGNS\nNot you? SMS BLOCKUPI Cust ID to 919951860002\nAxis Bank")).toEqual(["expense", 245050, "MYNTRA DESIGNS", "2026-12-20"]);
  });
  it("reads an amount without Rs, and a date that starts with the year", () => {
    expect(read("Dear UPI user A/C X1234 debited by 85.0 on date 24Dec26 trf to RAJU KIRANA Refno 612345678901. If not u? call 1800111109. -SBI")).toEqual(["expense", 8500, "RAJU KIRANA", "2026-12-24"]);
    expect(read("Spent Rs.300 On HDFC Bank Card 1234 At CROMA On 2026-12-19:10:22:11")).toEqual(["expense", 30000, "CROMA", "2026-12-19"]);
  });
  it("reads an automatic payment that has happened, and refuses one still to come", () => {
    expect(read("Rs 199.00 debited from A/c XX1234 for UPI AutoPay mandate towards SPOTIFY on 25-Dec-26")).toEqual(["expense", 19900, "SPOTIFY", "2026-12-25"]);
    expect(read("Rs 199.00 will be debited from A/c XX1234 for UPI AutoPay towards SPOTIFY on 28-Dec-26")).toBeNull();
    expect(read("UPI mandate of Rs 199 created for SPOTIFY. It is debited monthly.")).toBeNull();
  });
});
