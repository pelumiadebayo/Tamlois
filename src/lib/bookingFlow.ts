export type BookingStageId = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface BookingStage {
  id: BookingStageId;
  label: string;
}

const bookingStages: BookingStage[] = [
  { id: 0, label: "Category" },
  { id: 1, label: "Service" },
  { id: 2, label: "Optional extras" },
  { id: 3, label: "Schedule" },
  { id: 4, label: "Details" },
  { id: 5, label: "Summary" },
  { id: 6, label: "Payment" },
];

export function getBookingStages(hasOptionalExtras: boolean): BookingStage[] {
  return hasOptionalExtras
    ? bookingStages
    : bookingStages.filter((stage) => stage.id !== 2);
}

export function adjacentBookingStage(
  current: number,
  direction: "next" | "previous",
  hasOptionalExtras: boolean,
): BookingStageId {
  const stages = getBookingStages(hasOptionalExtras);
  const currentIndex = stages.findIndex((stage) => stage.id === current);
  if (currentIndex < 0) return current < 3 ? 3 : 6;
  const offset = direction === "next" ? 1 : -1;
  const nextIndex = Math.max(
    0,
    Math.min(stages.length - 1, currentIndex + offset),
  );
  return stages[nextIndex].id;
}
