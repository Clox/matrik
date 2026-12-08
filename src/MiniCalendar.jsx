import React, { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { asDate, dateKey, shiftDate } from "../shared/meal-plan.js";
import { inventoryDateStatus } from "../shared/inventory-calendar-status.js";

const monthFormat = new Intl.DateTimeFormat("sv-SE", { month: "long", year: "numeric" });
const dayFormat = new Intl.DateTimeFormat("sv-SE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const weekdays = ["Mån", "Tis", "Ons", "Tor", "Fre", "Lör", "Sön"];
const monthKey = (day) => `${day.slice(0, 7)}-01`;
function moveMonth(day, amount) {
  const date = asDate(monthKey(day));
  date.setMonth(date.getMonth() + amount);
  return dateKey(date);
}

// Selects an inclusive end date. A null end date means every upcoming day.
const statusNames = { done: "Alla relevanta måltider färdighandlade", pending: "Pågående inköpsbehov", planned: "Ännu inte inventerade måltider" };

export default function MiniCalendar({ today, end, mealDates = [], mealEntries = [], plan, needs, draft, onSelect, label = "Slutdatum" }) {
  const [month, setMonth] = useState(monthKey(end ?? today));
  const first = asDate(month);
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = asDate(shiftDate(moveMonth(month, 1), -1)).getDate();
  const mealSet = new Set(mealDates);
  return <div className="mini-calendar" aria-label={label}>
    <div className="mini-calendar-heading">
      <button type="button" className="mini-calendar-nav" aria-label="Föregående månad" disabled={month <= monthKey(today)} onClick={() => setMonth(moveMonth(month, -1))}><ChevronLeft size={18} aria-hidden="true" /></button>
      <strong>{monthFormat.format(first).replace(/^./, (letter) => letter.toLocaleUpperCase("sv-SE"))}</strong>
      <button type="button" className="mini-calendar-nav" aria-label="Nästa månad" onClick={() => setMonth(moveMonth(month, 1))}><ChevronRight size={18} aria-hidden="true" /></button>
    </div>
    <div className="mini-calendar-grid">
      {weekdays.map((day) => <span className="mini-calendar-weekday" key={day}>{day}</span>)}
      {Array.from({ length: offset }, (_, index) => <span key={`empty-${index}`} />)}
      {Array.from({ length: daysInMonth }, (_, index) => {
        const day = shiftDate(month, index);
        const past = day < today;
        const selected = end !== null && day === end;
        const inRange = day >= today && (end === null || day <= end);
        const status = plan && needs ? inventoryDateStatus(day, today, mealEntries, plan, needs, draft) : mealSet.has(day) ? "planned" : null;
        return <button key={day} type="button" className={`mini-calendar-day${inRange ? " is-in-range" : ""}${selected ? " is-end" : ""}${day === today ? " is-today" : ""}`} disabled={past} aria-label={`${label} ${dayFormat.format(asDate(day))}${!past && status ? `, ${statusNames[status]}` : past ? "" : ", inga relevanta planerade måltider"}`} title={!past && status ? statusNames[status] : undefined} aria-current={day === today ? "date" : undefined} aria-pressed={selected} onClick={() => onSelect(day)}>
          <span>{index + 1}</span>{!past && (status === "done" ? <span className="mini-calendar-check" aria-hidden="true">✓</span> : status ? <span className={`mini-calendar-dot is-${status}`} aria-hidden="true" /> : null)}
        </button>;
      })}
    </div>
    <div className="mini-calendar-legend" aria-label="Inköpsstatus">
      <span><span className="mini-calendar-check" aria-hidden="true">✓</span> Färdighandlat</span>
      <span><span className="mini-calendar-dot is-pending" aria-hidden="true" /> Inköp väntar</span>
      <span><span className="mini-calendar-dot is-planned" aria-hidden="true" /> Ej inventerat</span>
    </div>
  </div>;
}
