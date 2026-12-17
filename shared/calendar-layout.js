import { asDate } from "./meal-plan.js";

export function calendarColumns(width) {
  return Math.max(2, Math.min(7, Math.floor((width + 8) / 108)));
}

export function calendarMonths(days, columns) {
  const months = [];
  for (const day of days) {
    const key = day.slice(0, 7);
    if (months.at(-1)?.key !== key) {
      months.push({ key, offset: columns === 7 ? (asDate(day).getDay() + 6) % 7 : 0, days: [] });
    }
    months.at(-1).days.push(day);
  }
  return months;
}
