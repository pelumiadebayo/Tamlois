import { beforeEach, describe, expect, it, vi } from "vitest";

const firebaseMocks = vi.hoisted(() => ({
  ensureAnonymousBookingUser: vi.fn(async () => ({ uid: "customer-uid" })),
  getIdToken: vi.fn(async () => "firebase-id-token"),
  getToken: vi.fn(async () => ({ token: "app-check-token" })),
  getLimitedUseToken: vi.fn(async () => ({ token: "limited-app-check-token" })),
}));

vi.mock("firebase/app-check", () => ({
  getToken: firebaseMocks.getToken,
  getLimitedUseToken: firebaseMocks.getLimitedUseToken,
}));

vi.mock("../lib/firebase", () => ({
  appCheck: {},
  appCheckConfigurationError: "",
  auth: { currentUser: { getIdToken: firebaseMocks.getIdToken } },
  ensureAnonymousBookingUser: firebaseMocks.ensureAnonymousBookingUser,
  firebaseEnabled: true,
}));

const reservation = {
  bookingId: "00000000-0000-4000-8000-000000000001",
  bookingReference: "TAM-TEST",
  paystackReference: "TAM-reference",
  authorizationUrl: "https://checkout.paystack.com/access",
  accessCode: "access",
  expectedAmountKobo: 1_200_000,
  currency: "NGN" as const,
  paymentOption: "full" as const,
  holdExpiresAt: "2026-08-29T09:15:00.000Z",
  bookingStatus: "awaiting-payment",
  paymentStatus: "initialised",
  idempotentReplay: false,
};

describe("Netlify payment provider", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv(
      "VITE_PAYMENT_API_BASE_URL",
      "https://tamlois.netlify.app/.netlify/functions/",
    );
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  it("sends Firebase ID and limited-use App Check tokens when reserving", async () => {
    const fetcher = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json(reservation));
    const { NetlifyPaystackPaymentProvider } = await import(
      "../payments/provider"
    );
    const provider = new NetlifyPaystackPaymentProvider();
    const request = {
      requestId: reservation.bookingId,
      serviceId: "service-1",
      extraIds: [],
      date: "2026-08-29",
      startTime: "09:00",
      details: {
        fullName: "Test Client",
        phone: "08000000000",
        email: "test@example.com",
        preferredContact: "email" as const,
        concern: "",
        hopes: "",
        concernDuration: "",
        priorProfessionalTreatment: "",
        productsTreatments: "",
        note: "",
      },
      intakeResponses: {},
      policyConsent: {
        accepted: true,
        version: "v1",
        acceptedAt: "2026-08-29T09:00:00.000Z",
        sessionId: "session-1",
        policies: [
          { id: "policy", title: "Policy", summary: "Summary", version: 1 },
        ],
      },
      paymentOption: "full" as const,
    };

    await expect(provider.reserve(request)).resolves.toMatchObject(reservation);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe("https://tamlois.netlify.app/api/payments/reserve");
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer firebase-id-token",
    );
    expect(new Headers(init?.headers).get("X-Firebase-AppCheck")).toBe(
      "limited-app-check-token",
    );
    expect(JSON.parse(String(init?.body))).not.toHaveProperty("amount");
    expect(firebaseMocks.getLimitedUseToken).toHaveBeenCalledOnce();
  });

  it("surfaces safe API errors without exposing response internals", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json(
        { error: { code: "slot_unavailable", message: "That appointment is no longer available." } },
        { status: 409 },
      ),
    );
    const { NetlifyPaystackPaymentProvider } = await import(
      "../payments/provider"
    );
    const provider = new NetlifyPaystackPaymentProvider();
    await expect(provider.status(reservation.bookingId)).rejects.toThrow(
      "That appointment is no longer available.",
    );
  });
});
