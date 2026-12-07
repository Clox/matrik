import React, { useEffect, useState } from "react";
import AccountSettings from "./AccountSettings.jsx";
import { preferredHouseholdKey } from "./household-context.js";

const joinPath = /^\/join\/([A-HJ-NP-Z2-9]{6})$/i;
const roleName = { owner: "ägare", member: "medlem" };

export default function HouseholdStart({ status, onRecipes, onLogout }) {
  const linkCode = window.location.pathname.match(joinPath)?.[1]?.toUpperCase() || "";
  const [name, setName] = useState(status.displayName || "");
  const [householdName, setHouseholdName] = useState("");
  const [code, setCode] = useState(linkCode);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPrevious, setShowPrevious] = useState(true);
  const [linkPersonConfirmed, setLinkPersonConfirmed] = useState(false);

  useEffect(() => {
    if (!linkCode || !status.authenticated || status.needsRegistration) return;
    let active = true;
    fetch(`/api/invitations/preview/${linkCode}`, { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error);
        if (active) setPreview(body);
      }).catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [linkCode, status.authenticated, status.needsRegistration]);

  async function request(url, body, method = "POST") {
    setBusy(true); setError("");
    try {
      const response = await fetch(url, {
        method, headers: { "Content-Type": "application/json", "x-matrik-csrf": status.csrf },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Fel ${response.status}`);
      return result;
    } finally { setBusy(false); }
  }

  async function register(event) {
    event.preventDefault();
    try { await request("/api/account/register", { displayName: name }); window.location.reload(); }
    catch (failure) { setError(failure.message); }
  }
  async function create(event) {
    event.preventDefault();
    try { await request("/api/households", { name: householdName }); window.location.replace("/?plan=1"); }
    catch (failure) { setError(failure.message); }
  }
  async function checkCode(event) {
    event.preventDefault();
    setError(""); setPreview(null);
    try {
      const response = await fetch(`/api/invitations/preview/${encodeURIComponent(code.trim().toUpperCase())}`, { cache:"no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setPreview(body);
    } catch (failure) { setError(failure.message); }
  }
  async function accept() {
    try {
      const joined = await request("/api/invitations/accept", {
        code: code.trim().toUpperCase(), showPrevious, linkPersonConfirmed,
      });
      localStorage.setItem(preferredHouseholdKey(status.accountId), joined.householdId);
      window.location.replace("/?plan=1");
    } catch (failure) { setError(failure.message); }
  }

  return <main className="household-start">
    <img className="household-start-logo" src="/brand-mark.svg" alt="" />
    {status.needsRegistration ? <>
      <h1>Välkommen till Matrik!</h1>
      <p>Välj ett visningsnamn för ditt konto.</p>
      <form onSubmit={register}>
        <label htmlFor="account-name">Visningsnamn</label>
        <input id="account-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required />
        <button className="primary" disabled={busy}>Fortsätt</button>
      </form>
      {linkCode && <p>Din inbjudan sparas medan du registrerar dig. Du får bekräfta hushållet i nästa steg.</p>}
    </> : <>
      <h1>{preview ? `Gå med i ${preview.householdName}?` : "Välkommen till Matrik!"}</h1>
      {!preview && <p>Kom igång med din måltidsplanering, ensam eller tillsammans med andra.</p>}
      {preview ? <div className="household-start-confirm">
        <p>Du blir {roleName[preview.role] || preview.role} i hushållet <strong>{preview.householdName}</strong>.</p>
        {preview.preparedPersonId && <label><input type="checkbox" checked={linkPersonConfirmed} onChange={(event) => setLinkPersonConfirmed(event.target.checked)} /> Koppla mitt konto till den föreslagna personposten och behåll dess omdömen.</label>}
        {(status.memberships || []).length > 0 && <label><input type="checkbox" checked={showPrevious} onChange={(event) => setShowPrevious(event.target.checked)} /> Visa även mitt tidigare hushåll i hushållsväxlaren.</label>}
        {(status.memberships || []).length > 0 && <p>Detta är bara ditt visningsval. Tidigare hushåll och data finns kvar och kan visas igen under Inställningar → Hushåll.</p>}
        <button className="primary" disabled={busy} onClick={accept}>Bekräfta och gå med</button>
        <button className="secondary" onClick={() => { setPreview(null); window.history.replaceState({}, "", "/?plan=1"); }}>Avbryt</button>
      </div> : <div className="household-start-options">
        <form onSubmit={create}>
          <h2>Skapa hushåll</h2>
          <label htmlFor="household-name">Hushållets namn</label>
          <input id="household-name" value={householdName} onChange={(event) => setHouseholdName(event.target.value)} maxLength={80} required />
          <button className="primary" disabled={busy}>Skapa hushåll</button>
        </form>
        <form onSubmit={checkCode}>
          <h2>Gå med i ett hushåll</h2>
          <label htmlFor="invite-code">Inbjudningskod</label>
          <input id="invite-code" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} maxLength={6} autoCapitalize="characters" required />
          <button className="secondary" disabled={busy}>Kontrollera kod</button>
        </form>
      </div>}
      {onRecipes && <button className="secondary" onClick={onRecipes}>Visa recept</button>}
      <AccountSettings status={status} />
    </>}
    {error && <p className="notice" role="alert">{error}</p>}
    {onLogout && <button className="secondary" onClick={onLogout}>Logga ut</button>}
  </main>;
}
