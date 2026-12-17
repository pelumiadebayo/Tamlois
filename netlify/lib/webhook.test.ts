import { describe, expect, it } from "vitest";
import {
  isValidPaystackSignature,
  paystackModernSignature,
  paystackSignature,
  verifyPaystackModernSignature,
  verifyPaystackWebhookSignature,
} from "./webhook.js";

describe("Paystack webhook signatures", () => {
  const secret = "sk_test_example_only";
  const body = Buffer.from(
    JSON.stringify({ event: "charge.success", data: { reference: "ref-1" } }),
  );

  it("accepts an exact HMAC SHA-512 signature", () => {
    expect(
      isValidPaystackSignature(body, paystackSignature(body, secret), secret),
    ).toBe(true);
  });

  it("rejects invalid, malformed and payload-mismatched signatures", () => {
    expect(isValidPaystackSignature(body, "not-a-signature", secret)).toBe(
      false,
    );
    expect(
      isValidPaystackSignature(
        Buffer.from("different"),
        paystackSignature(body, secret),
        secret,
      ),
    ).toBe(false);
  });

  it("accepts the current timestamped signing-secret format", () => {
    const now = 1_760_270_400;
    const webhookSecret = "whsec_test_example_only";
    const signature = paystackModernSignature(body, now, webhookSecret);
    const header = `t=${now},v1=whk_testkey:${signature}`;

    expect(
      verifyPaystackModernSignature(body, header, [webhookSecret], now),
    ).toBe("whk_testkey");
    expect(
      verifyPaystackWebhookSignature(
        body,
        { modern: header, legacy: paystackSignature(body, secret) },
        { webhookSecrets: [webhookSecret], apiSecret: secret },
        now,
      ),
    ).toBe(true);
  });

  it("rejects stale modern signatures and never downgrades a bad modern header", () => {
    const signedAt = 1_760_270_400;
    const webhookSecret = "whsec_test_example_only";
    const header = `t=${signedAt},v1=whk_testkey:${paystackModernSignature(body, signedAt, webhookSecret)}`;

    expect(
      verifyPaystackModernSignature(
        body,
        header,
        [webhookSecret],
        signedAt + 301,
      ),
    ).toBeNull();
    expect(
      verifyPaystackWebhookSignature(
        body,
        { modern: "t=invalid", legacy: paystackSignature(body, secret) },
        { webhookSecrets: [webhookSecret], apiSecret: secret },
        signedAt,
      ),
    ).toBe(false);
  });
});
