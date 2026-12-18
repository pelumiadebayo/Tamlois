import { describe, expect, it } from "vitest";
import {
  bookingFromFirestore,
  normalizeBookingPaymentStatus,
} from "../repositories/firebaseBookingRepository";

describe("booking payment status hydration", () => {
  it("corrects an older paid deposit record to partially paid", () => {
    expect(normalizeBookingPaymentStatus("paid", 12_000, 24_000)).toBe(
      "partially-paid",
    );
  });

  it("keeps a fully settled booking paid", () => {
    expect(normalizeBookingPaymentStatus("paid", 24_000, 24_000)).toBe("paid");
  });

  it("hydrates the amount paid and outstanding balance from Firestore kobo fields", () => {
    const booking = bookingFromFirestore("booking-one", {
      reference: "TAM-TEST",
      serviceType: "salon",
      serviceId: "service-one",
      serviceNameSnapshot: "Natural hair care",
      subtotalKobo: 2_400_000,
      expectedAmountKobo: 1_200_000,
      amountPaidKobo: 1_200_000,
      balanceDueKobo: 1_200_000,
      paymentOption: "deposit_percentage",
      paymentStatus: "paid",
      customer: {},
    });

    expect(booking).toMatchObject({
      subtotal: 24_000,
      amountDueNow: 12_000,
      amountPaid: 12_000,
      balanceDue: 12_000,
      paymentStatus: "partially-paid",
    });
  });
});
