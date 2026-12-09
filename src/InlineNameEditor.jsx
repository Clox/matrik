import React, { useEffect, useRef, useState } from "react";
import { Check, Pencil, X } from "lucide-react";
import { t } from "./language.jsx";

export default function InlineNameEditor({ value, label, onSave }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const input = useRef(null);
  useEffect(() => { if (!editing) setDraft(value || ""); }, [value, editing]);
  function cancel() { setDraft(value || ""); setError(""); setEditing(false); }
  async function submit(event) {
    event.preventDefault();
    const name = draft.trim();
    if (!name || name.length > 80) { setError(t("Ange ett namn med högst 80 tecken.")); return; }
    setBusy(true); setError(""); setSaved(false);
    try { await onSave(name); setEditing(false); setSaved(true); }
    catch (failure) { setError(t(failure.message || "Namnet kunde inte sparas.")); }
    finally { setBusy(false); }
  }
  return <div className="inline-name-editor">
    <span className="inline-name-label">{label}</span>
    {editing ? <form onSubmit={submit} className="inline-name-form">
      <input ref={input} aria-label={label} value={draft} maxLength={80} required
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); cancel(); } }} />
      <button type="submit" className="icon-button" disabled={busy} aria-label={t("Spara namn")}><Check size={18} /></button>
      <button type="button" className="icon-button" disabled={busy} onClick={cancel} aria-label={t("Avbryt") }><X size={18} /></button>
    </form> : <div className="inline-name-display"><strong>{value}</strong><button type="button" className="icon-button" aria-label={t("Redigera visningsnamn")} onClick={() => { setSaved(false); setEditing(true); requestAnimationFrame(() => { input.current?.focus(); input.current?.select(); }); }}><Pencil size={17} /></button></div>}
    {saved && <small role="status">{t("Visningsnamnet är sparat.")}</small>}
    {error && <small className="notice" role="alert">{error}</small>}
  </div>;
}
