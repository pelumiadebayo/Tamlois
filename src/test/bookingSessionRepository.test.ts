import { beforeEach, describe, expect, it } from "vitest";
import { bookingDraftRepository } from "../repositories/bookingSessionRepository";

const DRAFT_KEY = "tamlois-booking-draft-v2";

beforeEach(() => sessionStorage.clear());

describe("booking draft flow migration", () => {
  it("moves a version-four schedule draft to the new schedule stage", () => {
    sessionStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        sessionId: "session-one",
        bookingId: "booking-one",
        bookingReference: "TAM-TEST-0001",
        flowVersion: 4,
        step: 2,
        category: "salon",
        serviceId: "svc-natural",
        extraIds: [],
        date: "2026-11-10",
        time: "09:00",
        details: {},
        intakeResponses: {},
        updatedAt: new Date().toISOString(),
      }),
    );

    const migrated = bookingDraftRepository.load();
    expect(migrated.step).toBe(3);
    expect(migrated.flowVersion).toBe(5);
    expect(migrated.date).toBe("2026-11-10");
  });
});
