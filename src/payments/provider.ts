import { getLimitedUseToken, getToken } from "firebase/app-check";
import {
  appCheck,
  appCheckConfigurationError,
  auth,
  ensureAnonymousBookingUser,
  firebaseEnabled,
} from "../lib/firebase";
import type {
  PaymentProvider,
  PaymentStatusResult,
  ReservationResult,
  ReservePaymentRequest,
} from "./contracts";

const RECOVERY_KEY = "tamlois-payment-reservation-v1";

const paymentApiBaseUrl = String(
  import.meta.env.VITE_PAYMENT_API_BASE_URL ?? "",
)
  .trim()
  .replace(/\/+$/, "")
  // Older deployments used the default Functions prefix. The payment API now
  // has a custom `/api/payments/:operation` route, so keep a stale public
  // variable from producing `/.netlify/functions/api/payments/...` requests.
  .replace(/\/\.netlify\/functions$/i, "");

export const paymentApiConfigured =
  firebaseEnabled &&
  Boolean(paymentApiBaseUrl) &&
  Boolean(appCheck) &&
  !appCheckConfigurationError;

export class NetlifyPaystackPaymentProvider implements PaymentProvider {
  async reserve(request: ReservePaymentRequest) {
    await ensureAnonymousBookingUser();
    const result = await call<ReservePaymentRequest, ReservationResult>(
      "reserve",
      request,
      true,
    );
    savePaymentRecovery(result);
    return result;
  }

  async verify(bookingId: string, paystackReference: string) {
    await ensureAnonymousBookingUser();
    const result = await call<
      { bookingId: string; paystackReference: string },
      PaymentStatusResult
    >("verify", { bookingId, paystackReference });
    savePaymentStatus(result);
    return result;
  }

  async status(bookingId: string) {
    await ensureAnonymousBookingUser();
    const result = await call<{ bookingId: string }, PaymentStatusResult>(
      "status",
      { bookingId },
    );
    savePaymentStatus(result);
    return result;
  }

  reverify(bookingId: string, reason: string) {
    return call<{ bookingId: string; reason: string }, PaymentStatusResult>(
      "reverify",
      { bookingId, reason },
    );
  }

  cancel(bookingId: string, reason: string) {
    return call<{ bookingId: string; reason: string }, PaymentStatusResult>(
      "cancel",
      { bookingId, reason },
    );
  }

  cleanupExpired(limit = 25) {
    return call<{ limit: number }, { scanned: number; expired: number }>(
      "cleanup",
      { limit },
    );
  }
}

export class MockPaymentProvider implements PaymentProvider {
  async reserve(request: ReservePaymentRequest): Promise<ReservationResult> {
    return {
      bookingId: request.requestId,
      bookingReference: `DEMO-${request.requestId.slice(0, 8).toUpperCase()}`,
      paystackReference: `demo-${request.requestId}`,
      authorizationUrl: `/#/booking/payment-callback?booking=${request.requestId}&reference=demo-${request.requestId}`,
      accessCode: "demo-access-code",
      expectedAmountKobo: 0,
      currency: "NGN",
      paymentOption: request.paymentOption,
      holdExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      bookingStatus: "awaiting-payment",
      paymentStatus: "initialised",
      idempotentReplay: false,
    };
  }

  async verify(
    bookingId: string,
    paystackReference: string,
  ): Promise<PaymentStatusResult> {
    if (paystackReference.includes("failed"))
      throw new Error("The demo gateway could not verify this payment.");
    if (paystackReference.includes("cancelled"))
      throw new Error("The demo Paystack checkout was cancelled.");
    if (paystackReference.includes("late"))
      return {
        ...mockStatus(bookingId),
        bookingStatus: "payment-received-slot-unavailable",
        requiresAdminAction: true,
      };
    if (paystackReference.includes("mismatch"))
      return {
        ...mockStatus(bookingId),
        bookingStatus: "awaiting-payment",
        paymentStatus: "amount-mismatch",
        requiresAdminAction: true,
      };
    if (paystackReference.includes("expired"))
      return {
        ...mockStatus(bookingId),
        bookingStatus: "expired",
        paymentStatus: "expired",
      };
    if (paystackReference.includes("pending"))
      return {
        ...mockStatus(bookingId),
        bookingStatus: "awaiting-payment",
        paymentStatus: "processing",
      };
    return mockStatus(bookingId);
  }

  async status(bookingId: string): Promise<PaymentStatusResult> {
    return {
      ...mockStatus(bookingId),
      bookingStatus: "awaiting-payment",
      paymentStatus: "processing",
    };
  }

  async reverify(bookingId: string): Promise<PaymentStatusResult> {
    return mockStatus(bookingId);
  }

  async cancel(bookingId: string): Promise<PaymentStatusResult> {
    return { ...mockStatus(bookingId), bookingStatus: "cancelled" };
  }

  async cleanupExpired(): Promise<{ scanned: number; expired: number }> {
    return { scanned: 0, expired: 0 };
  }
}

async function call<Input, Output>(
  operation: string,
  input: Input,
  limitedUseAppCheckToken = false,
) {
  if (!paymentApiBaseUrl)
    throw new Error("The secure payment API URL is not configured.");
  if (appCheckConfigurationError) throw new Error(appCheckConfigurationError);
  const user = auth?.currentUser;
  if (!user)
    throw new Error("A secure Firebase booking session is required.");
  if (!appCheck)
    throw new Error("Firebase App Check is not available for secure payments.");

  const [idToken, appCheckResult] = await Promise.all([
    user.getIdToken(),
    limitedUseAppCheckToken
      ? getLimitedUseToken(appCheck)
      : getToken(appCheck),
  ]);
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(
      `${paymentApiBaseUrl}/api/payments/${encodeURIComponent(operation)}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json",
          "X-Firebase-AppCheck": appCheckResult.token,
        },
        body: JSON.stringify(input),
        signal: controller.signal,
      },
    );
    const body = (await response.json().catch(() => null)) as
      | Output
      | { error?: { message?: string } }
      | null;
    if (!response.ok) {
      const message =
        body && typeof body === "object" && "error" in body
          ? body.error?.message
          : undefined;
      throw new Error(
        message || "The secure payment service is temporarily unavailable.",
      );
    }
    return body as Output;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      throw new Error(
        "The secure payment service took too long to respond. Please retry.",
      );
    const message =
      error && typeof error === "object" && "message" in error
        ? String(error.message)
        : "The secure payment service is temporarily unavailable.";
    throw new Error(message);
  } finally {
    window.clearTimeout(timeout);
  }
}

function mockStatus(bookingId: string): PaymentStatusResult {
  return {
    bookingId,
    bookingReference: `DEMO-${bookingId.slice(0, 8).toUpperCase()}`,
    bookingStatus: "confirmed",
    paymentStatus: "paid",
    expectedAmountKobo: 0,
    amountPaidKobo: 0,
    currency: "NGN",
    paymentOption: "full",
    requiresAdminAction: false,
    serviceName: "Demo service",
    appointmentDate: new Date().toISOString().slice(0, 10),
    startTime: "09:00",
    endTime: "10:00",
    preparation: "Demo preparation information.",
    address: "Tamlois clinic",
  };
}

export function savePaymentRecovery(result: ReservationResult) {
  sessionStorage.setItem(
    RECOVERY_KEY,
    JSON.stringify({
      bookingId: result.bookingId,
      paystackReference: result.paystackReference,
      holdExpiresAt: result.holdExpiresAt,
    }),
  );
}

function savePaymentStatus(result: PaymentStatusResult) {
  sessionStorage.setItem(
    RECOVERY_KEY,
    JSON.stringify({
      bookingId: result.bookingId,
      paystackReference: result.paystackReference,
      holdExpiresAt: result.holdExpiresAt,
    }),
  );
}

export function loadPaymentRecovery(): {
  bookingId: string;
  paystackReference?: string;
  holdExpiresAt?: string;
} | null {
  try {
    return JSON.parse(sessionStorage.getItem(RECOVERY_KEY) || "null");
  } catch {
    return null;
  }
}

export const paymentProvider: PaymentProvider = firebaseEnabled
  ? new NetlifyPaystackPaymentProvider()
  : new MockPaymentProvider();
