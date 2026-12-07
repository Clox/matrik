import React, { useEffect, useState } from "react";
import AccountSettings from "./AccountSettings.jsx";
import { preferredHouseholdKey } from "./household-context.js";

const joinPath = /^\/join\/([A-HJ-NP-Z2-9]{6})$/i;
const roleName = { owner: "ägare", member: "medlem" };

async function loadInvitation(code) {
  const response = await fetch(`/api/invitations/preview/${encodeURIComponent(code)}`, { cache: "no-store" });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || `Fel ${response.status}`);
  return body;
}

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
  const hasVisiblePrevious = (status.memberships || []).some(
    (item) => item.visible && item.householdId !== preview?.householdId,
  );

  useEffect(() => {
    if (!linkCode || !status.authenticated || status.needsRegistration) return;
    let active = true;
    loadInvitation(linkCode)
      .then((body) => { if (active) setPreview(body); })
      .catch((failure) => { if (active) setError(failure.message); });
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
      if (!response.ok) {
        const failure = new Error(result.error || `Fel ${response.status}`);
        failure.status = response.status;
        throw failure;
      }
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
    setBusy(true); setError(""); setPreview(null);
    try {
      setPreview(await loadInvitation(code.trim().toUpperCase()));
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  async function accept() {
    try {
      const joined = await request("/api/invitations/accept", {
        code: code.trim().toUpperCase(), showPrevious, linkPersonConfirmed,
      });
      localStorage.setItem(preferredHouseholdKey(status.accountId), joined.householdId);
      window.location.replace("/?plan=1");
    } catch (failure) {
      if (failure.status === 409) {
        try {
          const current = await loadInvitation(code.trim().toUpperCase());
          if (current.alreadyMember) {
            setPreview(current); setError("");
            return;
          }
        } catch { /* Keep the original error. */ }
      }
      setError(failure.message);
    }
  }
  function openHousehold() {
    localStorage.setItem(preferredHouseholdKey(status.accountId), preview.householdId);
    window.location.replace("/?plan=1");
  }
  function closeInvitation() {
    if (linkCode) {
      window.location.replace("/?plan=1");
      return;
    }
    setPreview(null); setError(""); setLinkPersonConfirmed(false);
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
      {!preview && <h1>{linkCode && error ? "Inbjudan kunde inte öppnas" : "Välkommen till Matrik!"}</h1>}
      {!linkCode && !preview && <p>Kom igång med din måltidsplanering, ensam eller tillsammans med andra.</p>}
      {!linkCode && !preview && <div className="household-start-options">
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
      {linkCode && !preview && !error && <p role="status">Kontrollerar inbjudan…</p>}
      {linkCode && error && <button className="secondary" onClick={closeInvitation}>Till Matrik</button>}
      {!linkCode && !preview && onRecipes && <button className="secondary" onClick={onRecipes}>Visa recept</button>}
      {!linkCode && !preview && <AccountSettings status={status} />}
      {preview && <div className="household-join-overlay">
        <section className="household-join-dialog" role="dialog" aria-modal="true" aria-labelledby="household-join-title"
          onKeyDown={(event) => { if (event.key === "Escape") closeInvitation(); }}>
          <p className="eyebrow">Inbjudan</p>
          {preview.alreadyMember ? <>
            <h2 id="household-join-title">Du är redan medlem i {preview.householdName}</h2>
            <p>Din roll ändras inte och inbjudan finns kvar för någon annan.</p>
            <div className="household-join-actions">
              <button type="button" className="primary" autoFocus onClick={openHousehold}>Öppna hushållet</button>
              <button type="button" className="secondary" onClick={closeInvitation}>Stäng</button>
            </div>
          </> : <>
            <h2 id="household-join-title">Gå med i {preview.householdName}?</h2>
            <p>Du blir {roleName[preview.role] || preview.role}.</p>
            {preview.preparedPersonId && <label className="household-join-choice">
              <input type="checkbox" checked={linkPersonConfirmed} onChange={(event) => setLinkPersonConfirmed(event.target.checked)} />
              <span>Koppla mitt konto till den föreslagna personposten och behåll dess omdömen.</span>
            </label>}
            {hasVisiblePrevious && <div className="household-join-visibility">
              <label className="household-join-choice">
                <input type="checkbox" checked={showPrevious} onChange={(event) => setShowPrevious(event.target.checked)} />
                <span>Visa även mina tidigare hushåll i växlaren.</span>
              </label>
              <p>Valet påverkar bara vad du själv ser. Du kan ändra det i Inställningar.</p>
            </div>}
            {error && <p className="notice" role="alert">{error}</p>}
            <div className="household-join-actions">
              <button type="button" className="primary" disabled={busy} autoFocus onClick={accept}>Bekräfta och gå med</button>
              <button type="button" className="secondary" onClick={closeInvitation}>Avbryt</button>
            </div>
          </>}
        </section>
      </div>}
    </>}
    {error && !preview && <p className="notice" role="alert">{error}</p>}
    {onLogout && !preview && <button className="secondary" onClick={onLogout}>Logga ut</button>}
  </main>;
}
