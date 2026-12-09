import { initialLanguage, t } from "./language.jsx";
import React, { useEffect, useState } from "react";
import { BookOpen, House, HousePlus, LogOut, UserRound } from "lucide-react";
import BackNavigation from "./BackNavigation.jsx";
import AccountSettings from "./AccountSettings.jsx";
import { preferredHouseholdKey } from "./household-context.js";

const joinPath = /^\/join\/([A-HJ-NP-Z2-9]{6})$/i;
const roleName = { owner: "ägare", member: "medlem" };
const registrationJoinKey = "matrik:join-after-registration";

async function loadInvitation(code) {
  const response = await fetch(`/api/invitations/preview/${encodeURIComponent(code)}`, { cache: "no-store" });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || `Fel ${response.status}`);
  return body;
}

export default function HouseholdStart({ status, onRecipes, onLogout }) {
  const linkCode = window.location.pathname.match(joinPath)?.[1]?.toUpperCase() || "";
  const [view, setView] = useState(() => new URLSearchParams(location.search).has("account") ? "account" : "choices");
  const [name, setName] = useState(status.displayName || "");
  const [householdName, setHouseholdName] = useState(() =>
    (status.language || initialLanguage()) === "es" ? "Mi hogar" : "Mitt hushåll");
  const [code, setCode] = useState(linkCode);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPrevious, setShowPrevious] = useState(true);
  const [linkPersonConfirmed, setLinkPersonConfirmed] = useState(false);
  const registrationStep = Boolean(linkCode && status.accountId &&
    sessionStorage.getItem(registrationJoinKey) === `${status.accountId}:${linkCode}`);
  const hasVisiblePrevious = (status.memberships || []).some(
    (item) => item.visible && item.householdId !== preview?.householdId,
  );

  useEffect(() => {
    if (!linkCode || !status.authenticated || status.needsRegistration) return;
    let active = true;
    loadInvitation(linkCode)
      .then((body) => { if (active) setPreview(body); })
      .catch((failure) => { if (active) setError(t(failure.message)); });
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
    try {
      await request("/api/account/register", { displayName: name });
      if (linkCode) sessionStorage.setItem(registrationJoinKey, `${status.accountId}:${linkCode}`);
      window.location.reload();
    }
    catch (failure) { setError(t(failure.message)); }
  }
  async function create(event) {
    event.preventDefault();
    try {
      const created = await request("/api/households", { name: householdName });
      localStorage.setItem(preferredHouseholdKey(status.accountId), created.id);
      window.location.replace("/?plan=1");
    }
    catch (failure) { setError(t(failure.message)); }
  }
  async function checkCode(event) {
    event.preventDefault();
    setBusy(true); setError(""); setPreview(null);
    try {
      setPreview(await loadInvitation(code.trim().toUpperCase()));
    } catch (failure) { setError(t(failure.message)); }
    finally { setBusy(false); }
  }
  async function accept() {
    try {
      const joined = await request("/api/invitations/accept", {
        code: code.trim().toUpperCase(), showPrevious, linkPersonConfirmed,
      });
      sessionStorage.removeItem(registrationJoinKey);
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
      setError(t(failure.message));
    }
  }
  function openHousehold() {
    sessionStorage.removeItem(registrationJoinKey);
    localStorage.setItem(preferredHouseholdKey(status.accountId), preview.householdId);
    window.location.replace("/?plan=1");
  }
  function closeInvitation() {
    sessionStorage.removeItem(registrationJoinKey);
    if (linkCode) {
      window.location.replace("/?plan=1");
      return;
    }
    setPreview(null); setError(""); setLinkPersonConfirmed(false);
  }
  function chooseView(next) { setView(next); setError(""); }

  return <main className="household-start">
    <img className="household-start-logo" src="/brand-mark.svg" alt="" />
    {status.needsRegistration ? <>
      <h1>{t("Välkommen till Matrik!")}</h1>
      <p>{t("Välj ett visningsnamn för ditt konto.")}</p>
      <form className="household-start-form" onSubmit={register}>
        <label htmlFor="account-name">{t("Visningsnamn")}</label>
        <input id="account-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required />
        <button className="primary" disabled={busy}>{t("Fortsätt")}</button>
      </form>
    </> : <>
      {registrationStep && preview && <p className="eyebrow">{t("Steg 2 av 2 · Hushåll")}</p>}
      {!preview && <h1>{linkCode && error ? t("Inbjudan kunde inte öppnas") : view === "account" ? t("Mitt konto") : t("Välkommen till Matrik!")}</h1>}
      {!linkCode && !preview && view === "choices" && <>
        <p>{t("Välj hur du vill börja.")}</p>
        <div className="household-start-options">
          <button type="button" className="household-start-option" onClick={() => chooseView("create")}><HousePlus size={25} />{t("Skapa hushåll")}</button>
          <button type="button" className="household-start-option" onClick={() => chooseView("join")}><House size={25} />{t("Gå med i ett hushåll")}</button>
        </div>
        <div className="household-start-links">
          {onRecipes && <button className="secondary" onClick={onRecipes}><BookOpen size={18} /> {t("Recept")}</button>}
          <button className="secondary" onClick={() => chooseView("account")}><UserRound size={18} /> {t("Mitt konto")}</button>
          {onLogout && <button className="secondary" onClick={onLogout}><LogOut size={18} /> {t("Logga ut")}</button>}
        </div>
      </>}
      {!linkCode && !preview && view === "create" && <>
        <BackNavigation onClick={() => chooseView("choices")}>{t("Tillbaka")}</BackNavigation>
        <form className="household-start-form" onSubmit={create}>
          <h2>{t("Skapa hushåll")}</h2>
          <label htmlFor="household-name">{t("Hushållets namn")}</label>
          <input id="household-name" value={householdName} onFocus={(event) => event.currentTarget.select()} onChange={(event) => setHouseholdName(event.target.value)} maxLength={80} required />
          <button className="primary" disabled={busy}>{t("Skapa hushåll")}</button>
        </form>
      </>}
      {!linkCode && !preview && view === "join" && <>
        <BackNavigation onClick={() => chooseView("choices")}>{t("Tillbaka")}</BackNavigation>
        <form className="household-start-form" onSubmit={checkCode}>
          <h2>{t("Gå med i ett hushåll")}</h2>
          <label htmlFor="invite-code">{t("Inbjudningskod")}</label>
          <input id="invite-code" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} maxLength={6} autoCapitalize="characters" required />
          <button className="primary" disabled={busy}>{t("Kontrollera kod")}</button>
        </form>
      </>}
      {!linkCode && !preview && view === "account" && <>
        <BackNavigation onClick={() => chooseView("choices")}>{t("Tillbaka")}</BackNavigation>
        <AccountSettings status={status} showHeading={false} />
      </>}
      {linkCode && !preview && !error && <p role="status">{t("Kontrollerar inbjudan…")}</p>}
      {linkCode && error && <button className="secondary" onClick={closeInvitation}>{t("Till Matrik")}</button>}
      {preview && <div className={registrationStep ? "household-join-step" : "household-join-overlay"}>
        <section className="household-join-dialog" role={registrationStep ? undefined : "dialog"} aria-modal={registrationStep ? undefined : "true"} aria-labelledby="household-join-title"
          onKeyDown={(event) => { if (event.key === "Escape") closeInvitation(); }}>
          {!registrationStep && <p className="eyebrow">{t("Inbjudan")}</p>}
          {preview.alreadyMember ? <>
            <h2 id="household-join-title">{t("Du är redan medlem i")} {preview.householdName}</h2>
            <p>{t("Din roll ändras inte och inbjudan finns kvar för någon annan.")}</p>
            <div className="household-join-actions">
              <button type="button" className="primary" autoFocus onClick={openHousehold}>{t("Öppna hushållet")}</button>
              <button type="button" className="secondary" onClick={closeInvitation}>{t("Stäng")}</button>
            </div>
          </> : <>
            <h2 id="household-join-title">{t("Gå med i")} {preview.householdName}?</h2>
            <p>{t("Du blir")} {t(roleName[preview.role]) || preview.role}.</p>
            {preview.preparedPersonId && <label className="household-join-choice">
              <input type="checkbox" checked={linkPersonConfirmed} onChange={(event) => setLinkPersonConfirmed(event.target.checked)} />
              <span>{t("Koppla mitt konto till den föreslagna personposten och behåll dess omdömen.")}</span>
            </label>}
            {hasVisiblePrevious && <div className="household-join-visibility">
              <label className="household-join-choice">
                <input type="checkbox" checked={showPrevious} onChange={(event) => setShowPrevious(event.target.checked)} />
                <span>{t("Visa även mina tidigare hushåll i växlaren.")}</span>
              </label>
              <p>{t("Valet påverkar bara vad du själv ser.")}</p>
            </div>}
            {error && <p className="notice" role="alert">{error}</p>}
            <div className="household-join-actions">
              <button type="button" className="primary" disabled={busy} autoFocus onClick={accept}>{t("Bekräfta och gå med")}</button>
              <button type="button" className="secondary" onClick={closeInvitation}>{t("Avbryt")}</button>
            </div>
          </>}
        </section>
      </div>}
    </>}
    {error && !preview && <p className="notice" role="alert">{error}</p>}
  </main>;
}
