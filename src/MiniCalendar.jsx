import React, { useState } from "react";
import { Utensils, IceCreamBowl } from "lucide-react";
import { t } from "./language.jsx";
import { inventoryMealStatuses, inventoryStatusGroups } from "../shared/inventory-calendar-status.js";
import CalendarGrid, { CalendarNavigation, dateLabel } from "./CalendarGrid.jsx";
import { monthStart, monthWeeks } from "./date-calendar.js";

const statusNames = { done: "Färdighandlat", pending: "Pågående inköpsbehov", planned: "Ännu inte inventerade måltider" };

export default function MiniCalendar({ today, end, mealDates = [], mealEntries = [], recipes = [], plan, needs, draft, onSelect, label = "Slutdatum" }) {
  const [month, setMonth] = useState(monthStart(end ?? today));
  const language = document.documentElement.lang === "es" ? "es" : "sv";
  const mealSet = new Set(mealDates);
  const days = monthWeeks(month).flatMap(w => w.days).filter(Boolean);
  const details = new Map(days.map(day => {
    const past = day < today;
    const groups = plan && needs ? inventoryStatusGroups(inventoryMealStatuses(day, today, mealEntries, plan, needs, draft, recipes)) : [];
    const status = groups.some(g => g.status === "pending") ? "pending" : groups.some(g => g.status === "planned") ? "planned" : groups.length ? "done" : mealSet.has(day) ? "planned" : null;
    const description = groups.map(g => `${t(g.type)}: ${t(statusNames[g.status])} (${g.count})`).join(", ");
    return [day, { past, groups, status, description, inRange: !past && (end === null || day <= end) }];
  }));
  const dayLabel = day => {
    const { past, status, description } = details.get(day);
    return `${t(label)} ${dateLabel(day, language)}${!past && status ? ", " + (description || t(statusNames[status])) : past ? "" : `, ${t("inga relevanta planerade måltider")}`}`;
  };
  return <div className="mini-calendar" aria-label={t(label)}>
    <CalendarNavigation month={month} onMonthChange={setMonth} language={language} minDate={today} />
    <CalendarGrid month={month} onMonthChange={setMonth} language={language} today={today} selected={end}
      isDisabled={day => day < today} onSelect={onSelect} dayLabel={dayLabel}
      dayClass={day => details.get(day).inRange ? "is-in-range" : ""}
      renderDay={day => {
        const { past, groups, status } = details.get(day);
        return <><span>{Number(day.slice(-2))}</span>
          {!past && groups.length > 0 && <span className="mini-calendar-marks" aria-hidden="true">
            {groups.map(g => <span key={g.type + g.status} className={`mini-meal-mark is-${g.status}`} title={`${t(g.type)} · ${t(statusNames[g.status])} · ${g.count}`}>
              {g.type === "Dessert" ? <IceCreamBowl /> : <Utensils />}{g.count > 1 && <small>{g.count}</small>}
            </span>)}
          </span>}
          {!past && !groups.length && status && <span className={`mini-calendar-dot is-${status}`} aria-hidden="true" />}
        </>;
      }} />
    <div className="date-field-footer"><button type="button" onClick={() => { setMonth(monthStart(today)); onSelect(today); }}>{t("Idag")}</button></div>
    <div className="mini-calendar-legend" aria-label={t("Inköpsstatus")}>
      <span><Utensils size={13} aria-hidden="true" />{t("Maträtt")}</span>
      <span><IceCreamBowl size={13} aria-hidden="true" />{t("Dessert")}</span>
      <span className="mini-meal-mark is-done">{t("Färdighandlat")}</span>
      <span className="mini-meal-mark is-pending">{t("Inköp väntar")}</span>
      <span className="mini-meal-mark is-planned">{t("Ej inventerat")}</span>
    </div>
  </div>;
}
