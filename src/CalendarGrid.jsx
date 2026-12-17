import React, { useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, addMonths, calendarDate, calendarLocale, mondayIndex, monthStart, monthWeeks } from "./date-calendar.js";

const words = {
  sv: { week: "Vecka", previous: "Föregående månad", next: "Nästa månad", month: "Månad", year: "År" },
  es: { week: "Semana", previous: "Mes anterior", next: "Mes siguiente", month: "Mes", year: "Año" },
};
const monthKey = (year, month) => `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`;
export function dateLabel(iso, language) {
  return new Intl.DateTimeFormat(calendarLocale(language), { dateStyle: "full", timeZone: "UTC" }).format(calendarDate(iso));
}
export function CalendarNavigation({ month, onMonthChange, language = "sv", minDate, maxDate }) {
  const w = words[language] || words.sv, locale = calendarLocale(language);
  const [year, index] = month.split("-").map(Number);
  const monthNames = Array.from({ length: 12 }, (_, i) =>
    new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(calendarDate(monthKey(2024, i + 1))));
  const minMonth = minDate ? monthStart(minDate) : "0001-01-01";
  const maxMonth = maxDate ? monthStart(maxDate) : "9999-12-01";
  const set = next => onMonthChange(next < minMonth ? minMonth : next > maxMonth ? maxMonth : next);
  const years = Array.from({ length: Math.min(Number(maxMonth.slice(0, 4)), year + 100) - Math.max(1, year - 100, Number(minMonth.slice(0, 4))) + 1 },
    (_, i) => Math.max(1, year - 100, Number(minMonth.slice(0, 4))) + i);
  return <div className="calendar-navigation">
    <button type="button" className="calendar-nav-arrow" aria-label={w.previous} disabled={monthStart(addMonths(month, -1)) < minMonth || month === "0001-01-01"} onClick={() => set(monthStart(addMonths(month, -1)))}><ChevronLeft size={18} aria-hidden="true" /></button>
    <select aria-label={w.month} value={index} onChange={event => set(monthKey(year, Number(event.target.value)))}>
      {monthNames.map((name, i) => <option key={name} value={i + 1} disabled={monthKey(year, i + 1) < minMonth || monthKey(year, i + 1) > maxMonth}>{name}</option>)}
    </select>
    <select aria-label={w.year} value={year} onChange={event => set(monthKey(Number(event.target.value), index))}>
      {years.map(y => <option key={y} value={y}>{y}</option>)}
    </select>
    <button type="button" className="calendar-nav-arrow" aria-label={w.next} disabled={month >= maxMonth} onClick={() => set(monthStart(addMonths(month, 1)))}><ChevronRight size={18} aria-hidden="true" /></button>
  </div>;
}

export default function CalendarGrid({ month, onMonthChange, language = "sv", today, selected, isDisabled = () => false,
  onSelect, dayLabel, dayClass = () => "", renderDay, autoFocus = false }) {
  const grid = useRef(null), pendingFocus = useRef(autoFocus);
  const [focused, setFocused] = useState(selected || today || month);
  const weeks = monthWeeks(month), w = words[language] || words.sv;
  const dates = weeks.flatMap(w => w.days).filter(Boolean);
  const usable = dates.filter(d => !isDisabled(d));
  const active = usable.includes(focused) ? focused : usable.includes(selected) ? selected : usable.includes(today) ? today : usable[0];
  const locale = calendarLocale(language);
  const weekdays = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(calendarDate(addDays("2024-01-01", i))));
  useLayoutEffect(() => {
    if (!pendingFocus.current || !active) return;
    pendingFocus.current = false;
    grid.current?.querySelector(`[data-date="${active}"]`)?.focus({ preventScroll: true });
  }, [active, month]);
  function keyDown(event, date) {
    let next;
    switch (event.key) {
      case "ArrowLeft": next = addDays(date, -1); break;
      case "ArrowRight": next = addDays(date, 1); break;
      case "ArrowUp": next = addDays(date, -7); break;
      case "ArrowDown": next = addDays(date, 7); break;
      case "Home": next = addDays(date, -mondayIndex(date)); break;
      case "End": next = addDays(date, 6 - mondayIndex(date)); break;
      case "PageUp": next = addMonths(date, event.shiftKey ? -12 : -1); break;
      case "PageDown": next = addMonths(date, event.shiftKey ? 12 : 1); break;
      default: return;
    }
    event.preventDefault();
    if (isDisabled(next) || next === date) return;
    pendingFocus.current = true;
    setFocused(next);
    if (monthStart(next) !== month) onMonthChange(monthStart(next));
  }
  return <table ref={grid} className="calendar-grid" role="grid" aria-label={language === "es" ? "Calendario" : "Kalender"}>
    <thead><tr><th scope="col" className="calendar-week-heading" title={w.week}>{w.week.slice(0, 1)}.</th>
      {weekdays.map((day, i) => <th scope="col" key={i}>{day}</th>)}</tr></thead>
    <tbody>{weeks.map(week => <tr key={week.year + "-" + week.week}>
      <th scope="row" className="calendar-week" title={`${w.week} ${week.week}, ${week.year}`} aria-label={`${w.week} ${week.week}, ${week.year}`}>{week.week}</th>
      {week.days.map((date, i) => <td key={date || "blank-" + i} role="gridcell" aria-selected={date ? date === selected : undefined}>
        {date && <button type="button" data-date={date} className={`calendar-day${date === today ? " is-today" : ""}${date === selected ? " is-selected" : ""} ${dayClass(date)}`}
          disabled={isDisabled(date)} tabIndex={date === active ? 0 : -1} aria-current={date === today ? "date" : undefined}
          aria-label={dayLabel?.(date) || dateLabel(date, language)} onFocus={() => setFocused(date)}
          onKeyDown={event => keyDown(event, date)} onClick={() => onSelect(date)}>{renderDay ? renderDay(date) : Number(date.slice(-2))}</button>}
      </td>)}
    </tr>)}</tbody>
  </table>;
}
