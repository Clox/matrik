import { t } from "./language.jsx";
import React, { useState } from "react";
import { ChevronLeft, ChevronRight, Utensils, IceCreamBowl } from "lucide-react";
import { asDate, dateKey, shiftDate } from "../shared/meal-plan.js";
import { inventoryMealStatuses, inventoryStatusGroups } from "../shared/inventory-calendar-status.js";
import { localeDate } from "./locale-date.js";

const monthFormat = localeDate({ month: "long", year: "numeric" });
const dayFormat = localeDate({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
const monthKey = (day) => `${day.slice(0, 7)}-01`;
function moveMonth(day, amount) {
  const date = asDate(monthKey(day));
  date.setMonth(date.getMonth() + amount);
  return dateKey(date);
}

// Selects an inclusive end date. A null end date means every upcoming day.
const statusNames = { done: "Färdighandlat", pending: "Pågående inköpsbehov", planned: "Ännu inte inventerade måltider" };

export default function MiniCalendar({ today, end, mealDates = [], mealEntries = [], recipes = [], plan, needs, draft, onSelect, label = "Slutdatum" }) {
  const [month, setMonth] = useState(monthKey(end ?? today));
  const first = asDate(month);
  const weekdays = Array.from({ length: 7 }, (_, index) => localeDate({ weekday: "short" }).format(new Date(2024, 0, index + 1)));
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = asDate(shiftDate(moveMonth(month, 1), -1)).getDate();
  const mealSet = new Set(mealDates);
  return <div className="mini-calendar" aria-label={t(label)}>
    <div className="mini-calendar-heading">
      <button type="button" className="mini-calendar-nav" aria-label={t("Föregående månad")} disabled={month <= monthKey(today)} onClick={() => setMonth(moveMonth(month, -1))}><ChevronLeft size={18} aria-hidden="true" /></button>
      <strong>{monthFormat.format(first).replace(/^./, (letter) => letter.toLocaleUpperCase(document.documentElement.lang === "es" ? "es" : "sv-SE"))}</strong>
      <button type="button" className="mini-calendar-nav" aria-label={t("Nästa månad")} onClick={() => setMonth(moveMonth(month, 1))}><ChevronRight size={18} aria-hidden="true" /></button>
    </div>
    <div className="mini-calendar-grid">
      {weekdays.map((day) => <span className="mini-calendar-weekday" key={day}>{day}</span>)}
      {Array.from({ length: offset }, (_, index) => <span key={`empty-${index}`} />)}
      {Array.from({ length: daysInMonth }, (_, index) => {
        const day = shiftDate(month, index);
        const past = day < today;
        const selected = end !== null && day === end;
        const inRange = day >= today && (end === null || day <= end);
        const groups = plan && needs ? inventoryStatusGroups(inventoryMealStatuses(day, today, mealEntries, plan, needs, draft, recipes)) : [];
        const status = groups.some(g => g.status === "pending") ? "pending" : groups.some(g => g.status === "planned") ? "planned" : groups.length ? "done" : mealSet.has(day) ? "planned" : null;
        const description = groups.map(g => `${t(g.type)}: ${t(statusNames[g.status])} (${g.count})`).join(", ");
        return <button key={day} type="button" className={`mini-calendar-day${inRange ? " is-in-range" : ""}${selected ? " is-end" : ""}${day === today ? " is-today" : ""}`} disabled={past} aria-label={`${t(label)} ${dayFormat.format(asDate(day))}${!past && status ? `, ${description || t(statusNames[status])}` : past ? "" : `, ${t("inga relevanta planerade måltider")}`}`} title={!past && status ? description || t(statusNames[status]) : undefined} aria-current={day === today ? "date" : undefined} aria-pressed={selected} onClick={() => onSelect(day)}>
          <span>{index + 1}</span>{!past && groups.length > 0 && <span className="mini-calendar-marks" aria-hidden="true">
            {groups.map(g => <span key={g.type + g.status} className={`mini-meal-mark is-${g.status}`} title={`${t(g.type)} · ${t(statusNames[g.status])} · ${g.count}`}>
              {g.type === "Dessert" ? <IceCreamBowl /> : <Utensils />}{g.count > 1 && <small>{g.count}</small>}
            </span>)}
          </span>}
          {!past && !groups.length && status && <span className={`mini-calendar-dot is-${status}`} aria-hidden="true" />}
        </button>;
      })}
    </div>
    <div className="mini-calendar-legend" aria-label={t("Inköpsstatus")}>
      <span><Utensils size={13} aria-hidden="true" />{t("Maträtt")}</span>
      <span><IceCreamBowl size={13} aria-hidden="true" />{t("Dessert")}</span>
      <span className="mini-meal-mark is-done">{t("Färdighandlat")}</span>
      <span className="mini-meal-mark is-pending">{t("Inköp väntar")}</span>
      <span className="mini-meal-mark is-planned">{t("Ej inventerat")}</span>
    </div>
  </div>;
}
