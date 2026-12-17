import { validIsoDate } from "./date-utils.js";

const pad = n => String(n).padStart(2, "0");
export const calendarLocale = language => language === "es" ? "es-ES" : "sv-SE";
export function calendarDate(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date;
}
export function calendarKey(date) {
  return `${String(date.getUTCFullYear()).padStart(4, "0")}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}
export function todayKey(now = new Date()) {
  return `${String(now.getFullYear()).padStart(4, "0")}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
export const monthStart = iso => iso.slice(0, 7) + "-01";
export function addDays(iso, count) {
  const date = calendarDate(iso);
  date.setUTCDate(date.getUTCDate() + count);
  const key = calendarKey(date);
  return validIsoDate(key) && key >= "0001-01-01" && key <= "9999-12-31" ? key : iso;
}
export function addMonths(iso, count) {
  const date = calendarDate(iso);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + count);
  if (date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) return iso;
  const last = new Date(date);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(day, last.getUTCDate()));
  return calendarKey(date);
}
export const mondayIndex = iso => (calendarDate(iso).getUTCDay() + 6) % 7;
export function isoWeek(iso) {
  const thursday = calendarDate(iso);
  thursday.setUTCDate(thursday.getUTCDate() + 3 - mondayIndex(iso));
  const year = thursday.getUTCFullYear();
  const first = new Date(0);
  first.setUTCHours(0, 0, 0, 0);
  first.setUTCFullYear(year, 0, 4);
  first.setUTCDate(first.getUTCDate() + 3 - (first.getUTCDay() + 6) % 7);
  return { year, week: 1 + Math.round((thursday - first) / 604800000) };
}
export function monthWeeks(month) {
  const first = monthStart(month);
  const offset = mondayIndex(first);
  const date = calendarDate(first);
  const year = date.getUTCFullYear(), index = date.getUTCMonth();
  const weeks = [];
  let day = 1 - offset;
  while (true) {
    const row = [];
    for (let i = 0; i < 7; i++, day++) {
      const current = new Date(date);
      current.setUTCDate(day);
      row.push(current.getUTCFullYear() === year && current.getUTCMonth() === index ? calendarKey(current) : null);
    }
    const representative = row.find(Boolean);
    if (!representative) break;
    weeks.push({ ...isoWeek(representative), days: row });
  }
  return weeks;
}
export function displayDate(iso, language) {
  if (!validIsoDate(iso || "")) return "";
  return language === "es" ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso;
}
export function parseDate(text, language) {
  const value = String(text || "").trim();
  const match = language === "es" && /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  const iso = match ? `${match[3]}-${match[2]}-${match[1]}` : value;
  return validIsoDate(iso) && iso >= "0001-01-01" ? iso : null;
}
