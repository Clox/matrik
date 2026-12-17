import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { validIsoDate } from "./date-utils.js";

const iso = (year, month, day) => `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

export default function DateField({ value, onChange, language = document.documentElement.lang || "sv", required = false, disabled = false, readOnly = false, onBlur, ...props }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value || "");
  const [month, setMonth] = useState(() => {
    const now = new Date();
    const seed = validIsoDate(value) ? value : iso(now.getFullYear(), now.getMonth() + 1, now.getDate());
    return seed.slice(0, 7);
  });
  const root = useRef(null);
  const toggle = useRef(null);
  const calendarId = useId();
  const canEdit = !disabled && !readOnly;
  useEffect(() => setDraft(value || ""), [value]);
  useEffect(() => { if (!canEdit) setOpen(false); }, [canEdit]);
  useEffect(() => { if (open && validIsoDate(value)) setMonth(value.slice(0, 7)); }, [open, value]);
  useEffect(() => {
    if (!open) return;
    const close = (event) => { if (!root.current?.contains(event.target)) setOpen(false); };
    const escape = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const locale = language === "es" ? "es" : "sv-SE";
  const [year, number] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, number - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const weekdays = Array.from({ length: 7 }, (_, index) => new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, index + 1))));
  const monthLabel = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(first);
  const shift = (delta) => { const next = new Date(Date.UTC(year, number - 1 + delta, 1)); setMonth(iso(next.getUTCFullYear(), next.getUTCMonth() + 1, 1).slice(0, 7)); };
  const choose = (selected) => {
    if (!canEdit) return;
    onChange({ target: { value: selected } });
    setDraft(selected);
    setOpen(false);
    toggle.current?.focus();
  };
  return <span className="date-field" ref={root}>
    <input {...props} type="text" inputMode="numeric" placeholder="2026-12-09" pattern="[0-9]{4}-[0-9]{2}-[0-9]{2}" required={required} disabled={disabled} readOnly={readOnly} value={draft} onChange={(event) => {
      setDraft(event.target.value);
      if (!event.target.value || validIsoDate(event.target.value)) onChange(event);
    }} onBlur={(event) => { if (!validIsoDate(draft)) setDraft(value || ""); onBlur?.(event); }} />
    <button ref={toggle} type="button" className="date-field-toggle" disabled={!canEdit} aria-label={language === "es" ? "Elegir fecha" : "Välj datum"} aria-expanded={open && canEdit} aria-controls={open && canEdit ? calendarId : undefined} onClick={() => setOpen(!open)}><CalendarDays size={18} aria-hidden="true" /></button>
    {open && canEdit && <div id={calendarId} className="date-field-popover" role="group" aria-label={language === "es" ? "Calendario" : "Kalender"}>
      <div className="date-field-month"><button type="button" onClick={() => shift(-1)} aria-label={language === "es" ? "Mes anterior" : "Föregående månad"}><ChevronLeft size={18} /></button><strong>{monthLabel}</strong><button type="button" onClick={() => shift(1)} aria-label={language === "es" ? "Mes siguiente" : "Nästa månad"}><ChevronRight size={18} /></button></div>
      <div className="date-field-grid">{weekdays.map((day, index) => <span key={index} className="date-field-weekday">{day}</span>)}{Array.from({ length: offset }, (_, index) => <span key={`blank-${index}`} />)}{Array.from({ length: days }, (_, index) => { const date = iso(year, number, index + 1); return <button type="button" key={date} aria-label={date} aria-current={date === value ? "date" : undefined} onClick={() => choose(date)}>{index + 1}</button>; })}</div>
    </div>}
  </span>;
}
