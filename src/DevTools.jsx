import React, { useEffect, useRef, useState } from "react";
import { InstallDialogs, useInstall } from "./install.jsx";
import { t } from "./language.jsx";
import "./dev-tools.css";

export default function DevTools() {
  const [open, setOpen] = useState(false);
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const container = useRef(null);
  const trigger = useRef(null);
  const install = useInstall();
  useEffect(() => {
    if (!open) return;
    let active = true;
    fetch("/api/status?probe=1", { cache: "no-store" })
      .then(r => r.ok ? r.json() : null)
      .then(s => { if (active) setAvailable(s?.devLoginAvailable === true); })
      .catch(() => { if (active) setAvailable(false); });
    const outside = e => { if (!container.current?.contains(e.target)) setOpen(false); };
    const key = e => { if (e.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => { active = false; document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", key); };
  }, [open]);
  async function login(account) {
    if (!account || !available || busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/auth/dev/login", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account, returnTo: location.pathname.startsWith("/join/") ? location.pathname : "/" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "DEV-inloggningen är inte tillgänglig.");
      location.assign(result.returnTo || "/");
    } catch (failure) { setError(t(failure.message)); setBusy(false); }
  }
  return <div className="matrik-dev-tools" ref={container}>
    <button ref={trigger} type="button" className="matrik-dev-tab" aria-label={t("Utvecklingsmeny")}
      aria-expanded={open} aria-controls="matrik-dev-menu" onClick={() => { setOpen(!open); setError(""); }}>
      <span aria-hidden="true">DEV</span>
    </button>
    {open && <section id="matrik-dev-menu" className="matrik-dev-menu" aria-label={t("Utvecklingsmeny")}>
      <strong>{t("Utvecklingsmiljö · testdata")}</strong>
      {available && <label>{t("Logga in direkt som testkonto")}
        <select value="" disabled={busy} onChange={e => login(e.target.value)}>
          <option value="">{t("Välj användare…")}</option>
          <option value="admin">{t("Testadministratör")}</option>
          <option value="member">{t("Testmedlem")}</option>
        </select>
      </label>}
      <a href="https://matrik.se/" target="_blank" rel="noopener noreferrer">{t("Till PROD")} ↗</a>
      {!install.installed && <button type="button" onClick={() => { setOpen(false); void install.install(); }}>{t("Installera Matrik DEV")}</button>}
      {error && <p role="alert">{error}</p>}
    </section>}
    <InstallDialogs state={install} language={document.documentElement.lang === "es" ? "es" : "sv"} />
  </div>;
}
