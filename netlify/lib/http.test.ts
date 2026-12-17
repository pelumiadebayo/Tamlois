import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  authenticateRequest,
  corsHeaders,
  type IdentityVerifier,
} from "./http.js";

describe("Netlify payment API security", () => {
  const verifier: IdentityVerifier = {
    verifyIdToken: vi.fn(async (token: string) => {
      if (token !== "valid-id-token") throw new Error("INVALID_TOKEN");
      return { uid: "customer-uid" };
    }),
    verifyAppCheckToken: vi.fn(async (token: string) => {
      if (token !== "valid-app-check") throw new Error("INVALID_APP_CHECK");
      return { alreadyConsumed: false };
    }),
  };

  beforeEach(() => {
    process.env.ALLOWED_FRONTEND_ORIGINS =
      "https://pelumiadebayo.github.io,http://localhost:5173";
    process.env.ENFORCE_APP_CHECK = "true";
    vi.clearAllMocks();
  });

  afterEach(() => {
    delete process.env.ALLOWED_FRONTEND_ORIGINS;
    delete process.env.ENFORCE_APP_CHECK;
  });

  it("allows only configured browser origins", () => {
    expect(corsHeaders("https://pelumiadebayo.github.io")).toMatchObject({
      "access-control-allow-origin": "https://pelumiadebayo.github.io",
    });
    expect(corsHeaders("https://attacker.example")).toBeNull();
  });

  it("rejects missing and invalid Firebase ID tokens", async () => {
    const missing = new Request("https://api.example.test/api/payments/status", {
      method: "POST",
      headers: { "x-firebase-appcheck": "valid-app-check" },
    });
    await expect(authenticateRequest(missing, {}, verifier)).rejects.toMatchObject<
      Partial<ApiError>
    >({ status: 401, code: "unauthenticated" });

    const invalid = new Request("https://api.example.test/api/payments/status", {
      method: "POST",
      headers: {
        authorization: "Bearer invalid-id-token",
        "x-firebase-appcheck": "valid-app-check",
      },
    });
    await expect(authenticateRequest(invalid, {}, verifier)).rejects.toMatchObject<
      Partial<ApiError>
    >({ status: 401, code: "unauthenticated" });
  });

  it("rejects missing or invalid App Check tokens", async () => {
    const missing = new Request("https://api.example.test/api/payments/status", {
      method: "POST",
      headers: { authorization: "Bearer valid-id-token" },
    });
    await expect(authenticateRequest(missing, {}, verifier)).rejects.toMatchObject<
      Partial<ApiError>
    >({ status: 401, code: "invalid-app-check" });

    const invalid = new Request("https://api.example.test/api/payments/status", {
      method: "POST",
      headers: {
        authorization: "Bearer valid-id-token",
        "x-firebase-appcheck": "invalid-app-check",
      },
    });
    await expect(authenticateRequest(invalid, {}, verifier)).rejects.toMatchObject<
      Partial<ApiError>
    >({ status: 401, code: "invalid-app-check" });
  });

  it("authenticates valid ID and limited-use App Check tokens", async () => {
    const request = new Request("https://api.example.test/api/payments/reserve", {
      method: "POST",
      headers: {
        authorization: "Bearer valid-id-token",
        "x-firebase-appcheck": "valid-app-check",
      },
    });
    await expect(
      authenticateRequest(
        request,
        { consumeAppCheckToken: true },
        verifier,
      ),
    ).resolves.toEqual({ uid: "customer-uid" });
    expect(verifier.verifyAppCheckToken).toHaveBeenCalledWith(
      "valid-app-check",
      { consume: true },
    );
  });
});
