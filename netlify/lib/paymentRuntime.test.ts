import { describe, expect, it } from "vitest";
import { EnvironmentConfigurationError } from "./env.js";
import { ApiError } from "./http.js";
import { paymentApiError } from "./paymentRuntime.js";

describe("payment API dependency errors", () => {
  it("identifies a missing server setting without exposing its value", () => {
    expect(
      paymentApiError(new EnvironmentConfigurationError("PAYSTACK_SECRET_KEY")),
    ).toMatchObject<Partial<ApiError>>({
      status: 503,
      code: "server-configuration-missing",
      details: { variable: "PAYSTACK_SECRET_KEY" },
    });
  });

  it("identifies Firestore permission failures", () => {
    expect(paymentApiError({ code: 7 })).toMatchObject<Partial<ApiError>>({
      status: 503,
      code: "firestore-permission-denied",
    });
  });
});
