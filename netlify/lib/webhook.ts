import { createHmac, timingSafeEqual } from "node:crypto";

const MODERN_SIGNATURE_TOLERANCE_SECONDS = 300;
const SHA512_HEX = /^[a-f0-9]{128}$/;

export function paystackLegacySignature(rawBody: Buffer, secret: string) {
  return createHmac("sha512", secret).update(rawBody).digest("hex");
}

export function paystackModernSignature(
  rawBody: Buffer,
  timestamp: number,
  secret: string,
) {
  return createHmac("sha512", secret)
    .update(`${timestamp}.`)
    .update(rawBody)
    .digest("hex");
}

/**
 * Verifies Paystack's current timestamped `Paystack-Signature` header.
 * Returns the matching key id without exposing signature material.
 */
export function verifyPaystackModernSignature(
  rawBody: Buffer,
  header: string | undefined,
  secrets: readonly string[],
  nowSeconds = Math.floor(Date.now() / 1000),
) {
  if (!header || !secrets.length) return null;

  let timestamp: number | null = null;
  const signatures: Array<{ keyId: string; hex: string }> = [];
  for (const part of header.split(",")) {
    const equalsIndex = part.indexOf("=");
    if (equalsIndex === -1) continue;
    const key = part.slice(0, equalsIndex).trim();
    const value = part.slice(equalsIndex + 1).trim();
    if (key === "t") {
      if (timestamp !== null || !/^\d+$/.test(value)) return null;
      timestamp = Number(value);
      continue;
    }
    if (key !== "v1") continue;
    const separatorIndex = value.indexOf(":");
    if (separatorIndex === -1) continue;
    signatures.push({
      keyId: value.slice(0, separatorIndex),
      hex: value.slice(separatorIndex + 1),
    });
  }

  if (
    timestamp === null ||
    !Number.isSafeInteger(timestamp) ||
    Math.abs(nowSeconds - timestamp) > MODERN_SIGNATURE_TOLERANCE_SECONDS ||
    signatures.length === 0
  )
    return null;

  for (const secret of secrets) {
    if (!secret) continue;
    const expected = Buffer.from(
      paystackModernSignature(rawBody, timestamp, secret),
      "hex",
    );
    for (const signature of signatures) {
      if (!/^whk_[A-Za-z0-9_-]+$/.test(signature.keyId)) continue;
      if (!SHA512_HEX.test(signature.hex)) continue;
      const received = Buffer.from(signature.hex, "hex");
      if (
        expected.length === received.length &&
        timingSafeEqual(expected, received)
      )
        return signature.keyId;
    }
  }
  return null;
}

export function verifyPaystackLegacySignature(
  rawBody: Buffer,
  receivedSignature: string | undefined,
  secret: string,
) {
  if (!receivedSignature || !SHA512_HEX.test(receivedSignature.toLowerCase()))
    return false;
  const expected = Buffer.from(paystackLegacySignature(rawBody, secret), "hex");
  const received = Buffer.from(receivedSignature, "hex");
  return (
    expected.length === received.length && timingSafeEqual(expected, received)
  );
}

export type PaystackSignatureHeaders = {
  modern?: string;
  legacy?: string;
};

/** Prefer the modern signing-secret scheme. A malformed modern signature is
 * never downgraded to the deprecated legacy header.
 */
export function verifyPaystackWebhookSignature(
  rawBody: Buffer,
  headers: PaystackSignatureHeaders,
  credentials: {
    webhookSecrets: readonly string[];
    apiSecret: string;
  },
  nowSeconds = Math.floor(Date.now() / 1000),
) {
  if (headers.modern)
    return Boolean(
      verifyPaystackModernSignature(
        rawBody,
        headers.modern,
        credentials.webhookSecrets,
        nowSeconds,
      ),
    );
  return verifyPaystackLegacySignature(
    rawBody,
    headers.legacy,
    credentials.apiSecret,
  );
}

/** @deprecated Use paystackLegacySignature. */
export const paystackSignature = paystackLegacySignature;

/** @deprecated Use verifyPaystackWebhookSignature. */
export const isValidPaystackSignature = verifyPaystackLegacySignature;
