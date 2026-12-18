import { describe, expect, it } from "vitest";
import { resolvePaymentReturn } from "../payments/callback";
import type { PaymentStatusResult } from "../payments/contracts";

const result: PaymentStatusResult = {
  bookingId: "00000000-0000-4000-8000-000000000001",
  bookingReference: "TAM-TEST",
  bookingStatus: "confirmed",
  paymentStatus: "paid",
  expectedAmountKobo: 2_400_000,
  amountPaidKobo: 2_400_000,
  currency: "NGN",
  paymentOption: "full",
  requiresAdminAction: false,
  serviceName: "Natural hair care",
  appointmentDate: "2026-12-12",
  startTime: "09:00",
  endTime: "12:00",
  preparation: "Arrive on time.",
  address: "Tamlois clinic",
};

describe("Paystack return handling", () => {
  it("opens the owned confirmation after a successful payment", () => {
    expect(resolvePaymentReturn(result)).toEqual({ kind: "confirmed" });
  });

  it("opens the owned confirmation after a successful deposit payment", () => {
    expect(
      resolvePaymentReturn({
        ...result,
        paymentStatus: "partially-paid",
        paymentOption: "deposit_percentage",
        expectedAmountKobo: 1_200_000,
        amountPaidKobo: 1_200_000,
      }),
    ).toEqual({ kind: "confirmed" });
  });

  it("keeps an abandoned or not-yet-confirmed checkout recoverable", () => {
    expect(
      resolvePaymentReturn({
        ...result,
        bookingStatus: "awaiting-payment",
        paymentStatus: "processing",
      }).kind,
    ).toBe("pending");
  });

  it("directs late-payment reconciliation cases to manual review", () => {
    const outcome = resolvePaymentReturn({
      ...result,
      bookingStatus: "payment-received-slot-unavailable",
      paymentStatus: "paid",
      requiresAdminAction: true,
    });
    expect(outcome).toMatchObject({
      kind: "failed",
      message: expect.stringContaining("needs review"),
    });
  });

  it("explains declined payments without treating them as paid", () => {
    const outcome = resolvePaymentReturn({
      ...result,
      bookingStatus: "payment-failed",
      paymentStatus: "failed",
    });
    expect(outcome).toMatchObject({ kind: "failed" });
  });
});
