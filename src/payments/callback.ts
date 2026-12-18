import type { PaymentStatusResult } from "./contracts";

export type PaymentReturnOutcome =
  | { kind: "confirmed" }
  | { kind: "pending"; message: string }
  | { kind: "failed"; message: string };

export function resolvePaymentReturn(
  result: PaymentStatusResult,
): PaymentReturnOutcome {
  if (result.requiresAdminAction) {
    return {
      kind: "failed",
      message:
        "Your payment needs review. Tamlois will reconcile it without charging you again.",
    };
  }

  if (["paid", "partially-paid"].includes(result.paymentStatus))
    return { kind: "confirmed" };

  if (
    result.paymentStatus === "processing" ||
    result.bookingStatus === "awaiting-payment"
  ) {
    return {
      kind: "pending",
      message:
        "Paystack has not confirmed this payment yet. You can check again safely.",
    };
  }

  return {
    kind: "failed",
    message:
      "Paystack did not confirm the payment. You can retry from your booking.",
  };
}
