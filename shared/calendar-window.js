import { shiftDate } from "./meal-plan.js";

export function calendarDays(first, count) {
  return Array.from({ length: count }, (_, index) => shiftDate(first, index));
}
