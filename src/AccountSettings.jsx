import { t } from "./language.jsx";
import React, { useState } from "react";
import LoginMethods from "./LoginMethods.jsx";

export default function AccountSettings({ status, showHeading = true }) {
  const [name, setName] = useState(status.displayName || "");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError(""); setSaved(false);
    try {
      const response = await fetch("/api/account", {
        method:"PATCH", headers:{"Content-Type":"application/json","x-matrik-csrf":status.csrf},
        body:JSON.stringify({displayName:name}),
      });
      const value = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(value.error || `Fel ${response.status}`);
      setName(value.displayName); setSaved(true);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <section className="account-settings">
    {showHeading && <h2>{t("Mitt konto")}</h2>}
    <form onSubmit={submit}>
      <label htmlFor="my-account-name">{t("Visningsnamn")}</label>
      <input id="my-account-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required />
      <button className="secondary" disabled={busy}>{t("Spara visningsnamn")}</button>
    </form>
    {saved && <p role="status">{t("Visningsnamnet är sparat.")}</p>}
    {error && <p className="notice" role="alert">{error}</p>}
    <LoginMethods status={status} />
    <p><a href="/integritet/">{t("Integritetspolicy")}</a></p>
  </section>;
}
