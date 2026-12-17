import type { Config } from "@netlify/functions";
import { z } from "zod";
import {
  requireEnvironment,
  webhookSigningSecrets,
} from "../lib/env.js";
import { PaymentServiceError } from "../lib/paymentService.js";
import { finalizePaystackWebhook } from "../lib/paymentRuntime.js";
import { verifyPaystackWebhookSignature } from "../lib/webhook.js";

const MAX_WEBHOOK_BYTES = 256 * 1024;
const eventSchema = z
  .object({
    event: z.string().max(100),
    data: z
      .object({ reference: z.string().min(8).max(100) })
      .passthrough(),
  })
  .passthrough();

export default async (request: Request) => {
  if (request.method !== "POST")
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { allow: "POST" },
    });

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_WEBHOOK_BYTES)
    return new Response("Payload Too Large", { status: 413 });
  const rawBody = Buffer.from(await request.arrayBuffer());
  if (rawBody.byteLength > MAX_WEBHOOK_BYTES)
    return new Response("Payload Too Large", { status: 413 });

  const valid = verifyPaystackWebhookSignature(
    rawBody,
    {
      modern: request.headers.get("paystack-signature") ?? undefined,
      legacy: request.headers.get("x-paystack-signature") ?? undefined,
    },
    {
      webhookSecrets: webhookSigningSecrets(),
      apiSecret: requireEnvironment("PAYSTACK_SECRET_KEY"),
    },
  );
  if (!valid) return new Response("Invalid signature", { status: 401 });

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return new Response("Invalid event", { status: 400 });
  }
  const parsed = eventSchema.safeParse(payload);
  if (!parsed.success) return new Response("Invalid event", { status: 400 });
  if (parsed.data.event !== "charge.success")
    return new Response("Ignored", { status: 200 });

  try {
    await finalizePaystackWebhook(parsed.data.data.reference, rawBody);
    return new Response("OK", { status: 200 });
  } catch (error) {
    if (error instanceof PaymentServiceError) {
      console.warn("Signed Paystack event was not applied", {
        reason: error.code,
      });
      return new Response("Event recorded for review", { status: 200 });
    }
    console.error("Paystack webhook processing failed", {
      errorName: error instanceof Error ? error.name : "unknown",
    });
    return new Response("Temporary processing failure", { status: 500 });
  }
};

export const config: Config = {
  path: "/api/payments/webhook",
};
