import { createHash } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import {
  adminCancellationSchema,
  bookingStatusLookupSchema,
  cleanupExpiredReservationsSchema,
  paymentReferenceSchema,
  reserveBookingSchema,
  reverifySchema,
} from "./contracts.js";
import {
  EnvironmentConfigurationError,
  requireEnvironment,
} from "./env.js";
import { serverFirestore } from "./firebaseAdmin.js";
import { ApiError } from "./http.js";
import {
  PaymentService,
  PaymentServiceError,
} from "./paymentService.js";
import {
  PaystackPaymentGateway,
  type PaymentGateway,
} from "./paystack.js";

export type PaymentOperation =
  | "reserve"
  | "verify"
  | "status"
  | "reverify"
  | "cancel"
  | "cleanup";

const operationSchemas: Record<PaymentOperation, z.ZodType> = {
  reserve: reserveBookingSchema,
  verify: paymentReferenceSchema,
  status: bookingStatusLookupSchema,
  reverify: reverifySchema,
  cancel: adminCancellationSchema,
  cleanup: cleanupExpiredReservationsSchema,
};

function gateway() {
  return new PaystackPaymentGateway(requireEnvironment("PAYSTACK_SECRET_KEY"));
}

function ownerUid() {
  return requireEnvironment("FIREBASE_OWNER_UID");
}

function unavailableGateway(): PaymentGateway {
  return {
    initialize: async () => {
      throw new Error("NOT_AVAILABLE");
    },
    verify: async () => {
      throw new Error("NOT_AVAILABLE");
    },
  };
}

export function paymentService(paymentGateway: PaymentGateway = gateway()) {
  return new PaymentService(
    serverFirestore(),
    paymentGateway,
    requireEnvironment("APP_PUBLIC_URL"),
    ownerUid(),
  );
}

function requireOwner(uid: string) {
  if (uid !== ownerUid())
    throw new ApiError(
      403,
      "permission-denied",
      "Only the configured Tamlois owner can perform this operation.",
    );
}

function parseInput<T>(schema: z.ZodType<T>, value: unknown) {
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw new ApiError(
      400,
      "invalid-argument",
      "The payment request contains invalid or incomplete fields.",
      parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        code: issue.code,
      })),
    );
  return parsed.data;
}

export async function runPaymentOperation(
  operation: PaymentOperation,
  uid: string,
  rawInput: unknown,
) {
  const input = parseInput(operationSchemas[operation], rawInput);
  try {
    switch (operation) {
      case "reserve":
        return paymentService().reserveAndInitialize(
          uid,
          input as z.infer<typeof reserveBookingSchema>,
        );
      case "verify": {
        const value = input as z.infer<typeof paymentReferenceSchema>;
        return paymentService().verifyAndFinalize(
          uid,
          value.bookingId,
          value.paystackReference,
        );
      }
      case "status": {
        const value = input as z.infer<typeof bookingStatusLookupSchema>;
        return paymentService(unavailableGateway()).status(uid, value.bookingId);
      }
      case "reverify": {
        requireOwner(uid);
        const value = input as z.infer<typeof reverifySchema>;
        const booking = await serverFirestore()
          .doc(`bookings/${value.bookingId}`)
          .get();
        const reference = booking.data()?.paystackReference;
        if (!booking.exists || typeof reference !== "string")
          throw new PaymentServiceError(
            "BOOKING_NOT_FOUND",
            "This booking has no Paystack payment attempt.",
          );
        return paymentService().verifyAndFinalize(
          uid,
          value.bookingId,
          reference,
          "admin-reverify",
          value.reason,
        );
      }
      case "cancel": {
        requireOwner(uid);
        const value = input as z.infer<typeof adminCancellationSchema>;
        return paymentService(unavailableGateway()).cancelAsAdmin(
          uid,
          value.bookingId,
          value.reason,
        );
      }
      case "cleanup": {
        requireOwner(uid);
        const value = input as z.infer<
          typeof cleanupExpiredReservationsSchema
        >;
        return paymentService(unavailableGateway()).cleanupExpiredReservationsAsAdmin(
          uid,
          value.limit,
        );
      }
    }
  } catch (error) {
    throw paymentApiError(error);
  }
}

export async function cleanupExpiredReservations(limit = 50) {
  return paymentService(unavailableGateway()).cleanupExpiredReservationsAsAdmin(
    ownerUid(),
    limit,
  );
}

export async function finalizePaystackWebhook(
  reference: string,
  rawBody: Buffer,
) {
  const eventId = createHash("sha256").update(rawBody).digest("hex");
  const verified = await gateway().verify(reference);
  try {
    return await paymentService().finalizeVerifiedPayment(verified, {
      source: "webhook",
      eventId,
    });
  } catch (error) {
    if (error instanceof PaymentServiceError) {
      await serverFirestore().doc(`paymentReconciliations/${eventId}`).set(
        {
          eventId,
          source: "webhook",
          paystackReference: verified.reference,
          paystackTransactionId: verified.id,
          paymentStatus: verified.status,
          amountPaidKobo: verified.amountKobo,
          currency: verified.currency,
          reasonCode: error.code,
          requiresAdminAction: true,
          resolved: false,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
    }
    throw error;
  }
}

export function paymentApiError(error: unknown) {
  if (error instanceof ApiError) return error;
  if (error instanceof EnvironmentConfigurationError)
    return new ApiError(
      503,
      "server-configuration-missing",
      `The secure payment service is missing the ${error.variableName} server setting.`,
      { variable: error.variableName },
    );
  const dependencyCode = externalDependencyCode(error);
  if (["7", "permission-denied", "PERMISSION_DENIED"].includes(dependencyCode))
    return new ApiError(
      503,
      "firestore-permission-denied",
      "The payment service account cannot access the Tamlois Firestore database.",
    );
  if (
    [
      "4",
      "13",
      "14",
      "deadline-exceeded",
      "internal",
      "unavailable",
      "DEADLINE_EXCEEDED",
      "INTERNAL",
      "UNAVAILABLE",
    ].includes(dependencyCode)
  )
    return new ApiError(
      503,
      "firestore-unavailable",
      "The Tamlois Firestore database is temporarily unavailable.",
    );
  if (!(error instanceof PaymentServiceError)) return error;
  const status =
    error.code === "UNAUTHENTICATED"
      ? 401
      : error.code === "FORBIDDEN"
        ? 403
        : error.code === "BOOKING_NOT_FOUND"
          ? 404
          : error.code === "SLOT_UNAVAILABLE" ||
              error.code === "POLICY_CHANGED" ||
              error.code === "SERVICE_UNAVAILABLE" ||
              error.code === "PAYMENT_OPTION_DISABLED"
            ? 409
            : error.code === "INVALID_REQUEST" ||
                error.code === "REFERENCE_MISMATCH"
              ? 400
              : 409;
  return new ApiError(status, error.code.toLowerCase(), error.message, {
    reason: error.code,
  });
}

function externalDependencyCode(error: unknown) {
  if (!error || typeof error !== "object" || !("code" in error)) return "";
  return String(error.code);
}

export function isPaymentOperation(value: string): value is PaymentOperation {
  return value in operationSchemas;
}
