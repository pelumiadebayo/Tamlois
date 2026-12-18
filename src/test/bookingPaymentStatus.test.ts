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

  it("hydrates customer and cost details from legacy booking fields", () => {
    const booking = bookingFromFirestore("legacy-booking", {
      bookingReference: "TAM-LEGACY",
      serviceType: "salon",
      serviceId: "service-one",
      serviceName: "Natural hair care",
      subtotal: 32_500,
      fullName: "Ada Okafor",
      email: "ada@example.com",
      phone: "08012345678",
      extras: [
        {
          id: "extra-one",
          name: "Clay detox",
          price: 8_500,
          duration: 30,
        },
      ],
    });

    expect(booking).toMatchObject({
      reference: "TAM-LEGACY",
      serviceName: "Natural hair care",
      fullName: "Ada Okafor",
      email: "ada@example.com",
      phone: "08012345678",
      subtotal: 32_500,
      extras: [{ name: "Clay detox", price: 8_500 }],
    });
  });
});
