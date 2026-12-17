import type { Config } from "@netlify/functions";
import { cleanupExpiredReservations } from "../lib/paymentRuntime.js";

export default async () => {
  const result = await cleanupExpiredReservations(50);
  console.log("Expired payment holds cleaned", result);
};

export const config: Config = {
  schedule: "*/15 * * * *",
};
