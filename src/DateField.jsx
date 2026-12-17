import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays } from "lucide-react";
import CalendarGrid, { CalendarNavigation } from "./CalendarGrid.jsx";
import { displayDate, monthStart, parseDate, todayKey } from "./date-calendar.js";

const copy = {
  sv: { open: "Välj datum", today: "Idag", format: "ÅÅÅÅ-MM-DD", invalid: "Ange ett giltigt datum som ÅÅÅÅ-MM-DD.", range: "Datumet ligger utanför tillåtet intervall." },
  es: { open: "Elegir fecha", today: "Hoy", format: "DD/MM/AAAA", invalid: "Introduce una fecha válida como DD/MM/AAAA.", range: "La fecha está fuera del intervalo permitido." },
};
const supportsPopover = () => typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;

export default function DateField({ value = "", onChange, language = document.documentElement.lang === "es" ? "es" : "sv",
  required = false, disabled = false, readOnly = false, onBlur, min, max, ...props }) {
  const root = useRef(null), input = useRef(null), toggle = useRef(null), popup = useRef(null);
  const calendarId = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => displayDate(value, language));
  const [month, setMonth] = useState(() => monthStart(parseDate(value, "sv") || todayKey()));
  const w = copy[language] || copy.sv, editable = !disabled && !readOnly;
  const today = todayKey(), selected = parseDate(value, "sv");
  const isDisabled = date => Boolean((min && date < min) || (max && date > max));
  const valid = date => date && !isDisabled(date);
  const close = (restore = false) => {
    setOpen(false);
    if (restore) toggle.current?.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    setDraft(displayDate(value, language));
    input.current?.setCustomValidity(value && !parseDate(value, "sv") ? w.invalid : value && !valid(value) ? w.range : "");
  }, [value, language, min, max, w.invalid, w.range]);
  useLayoutEffect(() => {
    if (!editable && open) setOpen(false);
  }, [editable, open]);
  useLayoutEffect(() => {
    if (!open || !editable || !popup.current) return;
    const panel = popup.current;
    const native = supportsPopover();
    if (native) panel.showPopover();
    const position = () => {
      if (!root.current) return;
      const rect = root.current.getBoundingClientRect();
      const vv = window.visualViewport;
      const viewportLeft = vv?.offsetLeft || 0, top = vv?.offsetTop || 0;
      const width = vv?.width || document.documentElement.clientWidth;
      const height = vv?.height || document.documentElement.clientHeight;
      // The root's layout rectangle excludes a reserved scrollbar gutter, which
      // visualViewport and clientWidth can still include in some browsers.
      const layout = document.documentElement.getBoundingClientRect();
      const left = Math.max(viewportLeft, layout.left);
      const right = Math.min(viewportLeft + width, layout.right);
      const gap = 6, edge = 8;
      panel.style.width = `min(22rem, ${Math.max(0, right - left - edge * 2)}px)`;
      panel.style.maxHeight = `${Math.max(0, height - edge * 2)}px`;
      panel.classList.toggle("is-compact", height < 340);
      const h = panel.getBoundingClientRect().height, pWidth = panel.getBoundingClientRect().width;
      const below = top + height - rect.bottom - gap - edge;
      const above = rect.top - top - gap - edge;
      const y = below >= h || below >= above ? rect.bottom + gap : rect.top - gap - h;
      panel.style.left = `${Math.max(left + edge, Math.min(rect.left, right - pWidth - edge))}px`;
      panel.style.top = `${Math.max(top + edge, Math.min(y, top + height - h - edge))}px`;
    };
    position();
    panel.querySelector('[data-date][tabindex="0"]')?.focus({ preventScroll: true });
    const outside = event => {
      if (!root.current?.contains(event.target) && !panel.contains(event.target)) setOpen(false);
    };
    const escape = event => {
      if (event.key !== "Escape" || (!root.current?.contains(event.target) && !panel.contains(event.target))) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      toggle.current?.focus({ preventScroll: true });
    };
    const observer = new ResizeObserver(position);
    observer.observe(panel);
    observer.observe(document.documentElement);
    if (root.current) observer.observe(root.current);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    window.visualViewport?.addEventListener("resize", position);
    window.visualViewport?.addEventListener("scroll", position);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      window.visualViewport?.removeEventListener("resize", position);
      window.visualViewport?.removeEventListener("scroll", position);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape, true);
      if (native && panel.matches(":popover-open")) panel.hidePopover();
    };
  }, [open, editable]);
  function choose(date) {
    if (!editable || !valid(date)) return;
    setDraft(displayDate(date, language));
    input.current?.setCustomValidity("");
    onChange({ target: { value: date } });
    close(true);
  }
  function show() {
    if (!editable) return;
    if (open) { close(true); return; }
    const initial = selected && valid(selected) ? selected : valid(today) ? today : min || max || today;
    setMonth(monthStart(initial));
    setOpen(true);
  }
  const target = open && editable && typeof document !== "undefined"
    ? root.current?.closest("dialog[open]") || document.body : null;
  return <span className="date-field" ref={root}>
    <input {...props} ref={input} type="text" inputMode="text" placeholder={w.format} title={w.format}
      autoComplete="off" required={required} disabled={disabled} readOnly={readOnly} value={draft}
      aria-invalid={Boolean(draft && (!parseDate(draft, language) || !valid(parseDate(draft, language)))) || undefined}
      onChange={event => {
        const text = event.target.value, parsed = parseDate(text, language);
        setDraft(text);
        event.target.setCustomValidity(text && !parsed ? w.invalid : parsed && !valid(parsed) ? w.range : "");
        if (!text || (parsed && valid(parsed))) onChange({ target: { value: parsed || "" } });
      }}
      onBlur={event => {
        if (selected && ((!draft && required) || parseDate(draft, language) === selected)) setDraft(displayDate(selected, language));
        onBlur?.(event);
      }} />
    <button ref={toggle} type="button" className="date-field-toggle" disabled={!editable} aria-label={w.open}
      aria-expanded={open && editable} aria-controls={open && editable ? calendarId : undefined} onClick={show}>
      <CalendarDays size={19} aria-hidden="true" />
    </button>
    {target && createPortal(<div ref={popup} id={calendarId} className="date-field-popover"
      {...(supportsPopover() ? { popover: "manual" } : {})}>
      <CalendarNavigation month={month} onMonthChange={setMonth} language={language} minDate={min} maxDate={max} />
      <CalendarGrid month={month} onMonthChange={setMonth} language={language}
        today={today} selected={selected} isDisabled={isDisabled} onSelect={choose} />
      <div className="date-field-footer"><button type="button" disabled={!valid(today)} onClick={() => choose(today)}>{w.today}</button></div>
    </div>, target)}
  </span>;
}
