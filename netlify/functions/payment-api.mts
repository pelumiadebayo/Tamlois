import type { Config, Context } from "@netlify/functions";
import {
  authenticateRequest,
  enforceRequestOrigin,
  errorResponse,
  jsonResponse,
  parseJsonBody,
  preflightResponse,
} from "../lib/http.js";
import {
  isPaymentOperation,
  runPaymentOperation,
} from "../lib/paymentRuntime.js";

export default async (request: Request, context: Context) => {
  const preflight = preflightResponse(request);
  if (preflight) return preflight;

  let cors: Record<string, string> = {};
  try {
    cors = enforceRequestOrigin(request);
    if (request.method !== "POST")
      return jsonResponse(
        { error: { code: "method-not-allowed", message: "Use POST." } },
        { status: 405, headers: { allow: "POST, OPTIONS" } },
        cors,
      );
    const operation = context.params.operation ?? "";
    if (!isPaymentOperation(operation))
      return jsonResponse(
        { error: { code: "not-found", message: "Payment endpoint not found." } },
        { status: 404 },
        cors,
      );
    const identity = await authenticateRequest(request, {
      consumeAppCheckToken: operation === "reserve",
    });
    const result = await runPaymentOperation(
      operation,
      identity.uid,
      await parseJsonBody(request),
    );
    return jsonResponse(result, { status: 200 }, cors);
  } catch (error) {
    return errorResponse(error, cors);
  }
};

export const config: Config = {
  path: "/api/payments/:operation",
  excludedPath: ["/api/payments/webhook"],
};
