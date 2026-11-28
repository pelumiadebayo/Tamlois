import { describe, expect, it } from "vitest";
import {
  adjacentBookingStage,
  getBookingStages,
} from "../lib/bookingFlow";

describe("booking stage routing", () => {
  it("places optional extras after the selected main service", () => {
    expect(getBookingStages(true).map((stage) => stage.label)).toEqual([
      "Category",
      "Service",
      "Optional extras",
      "Schedule",
      "Details",
      "Summary",
      "Payment",
    ]);
    expect(adjacentBookingStage(1, "next", true)).toBe(2);
    expect(adjacentBookingStage(2, "next", true)).toBe(3);
  });

  it("skips optional extras when the service has none", () => {
    expect(getBookingStages(false).map((stage) => stage.label)).not.toContain(
      "Optional extras",
    );
    expect(adjacentBookingStage(1, "next", false)).toBe(3);
    expect(adjacentBookingStage(3, "previous", false)).toBe(1);
  });
});
