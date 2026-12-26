import { t } from "./language.jsx";
import React, { useEffect, useState } from "react";
import { Ellipsis, HousePlus, LogIn, MailPlus, Pencil, Plus } from "lucide-react";
import BackNavigation from "./BackNavigation.jsx";
import { SettingsHeading } from "./SettingsLayout.jsx";
import { readApiResponse } from "./api-response.js";
import { currentMealPlan, sendMealAction } from "./meal-plan-actions.js";
import { preferredHouseholdKey } from "./household-context.js";
import MatrikDialog from "./MatrikDialog.jsx";
import { dialogCopy } from "./dialog-copy.js";
import { signalInvitationsChanged } from "./InvitationMonitor.jsx";
import DismissibleDetails from "./DismissibleDetails.jsx";

const roleName = { owner: "Ägare", member: "Medlem", limited: "Begränsad medlem" };

export default function HouseholdSettings({ status, householdId, onBack }) {
  const membership = status.memberships?.find((item) => item.householdId === householdId);
  const isOwner = membership?.role === "owner";
  const [roster, setRoster] = useState({ people: [], unlinkedMembers: [] });
  const [plan, setPlan] = useState(currentMealPlan());
  const [invites, setInvites] = useState([]);
  const [newInvite, setNewInvite] = useState(null);
  const [inviteRole, setInviteRole] = useState("member");
  const [form, setForm] = useState(null);
  const [name, setName] = useState("");
  const [householdName, setHouseholdName] = useState(membership?.name || "");
  const [servings, setServings] = useState(String(currentMealPlan()?.settings?.servings ?? ""));
  const [code, setCode] = useState("");
  const [joinPreview, setJoinPreview] = useState(null);
  const [joinError, setJoinError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [accountDetails, setAccountDetails] = useState(null);
  const base = `/api/households/${householdId}`;

  async function api(url, method = "GET", body) {
    const response = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json", "x-matrik-csrf": status.csrf } :
        method !== "GET" ? { "x-matrik-csrf": status.csrf } : {},
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const value = await readApiResponse(response, url, t);
    return value;
  }
  const refresh = async () => {
    const [people, invitations] = await Promise.all([
      api(`${base}/people`), isOwner ? api(`${base}/invitations`) : [],
    ]);
    setRoster(people); setInvites(invitations);
  };
  useEffect(() => {
    let active = true;
    const changed = (event) => {
      if (active) { setPlan(event.detail); setServings(String(event.detail.settings?.servings || 4)); }
    };
    const reconnected = () => { void refresh().then(() => { if (active) setError(""); }).catch(() => {}); };
    window.addEventListener("matrik:plan-changed", changed);
    window.addEventListener("online", reconnected);
    window.addEventListener("matrik:invites-updated", reconnected);
    void refresh().catch((failure) => { if (active && navigator.onLine) setError(failure.message); });
    return () => {
      active = false;
      window.removeEventListener("matrik:plan-changed", changed);
      window.removeEventListener("online", reconnected);
      window.removeEventListener("matrik:invites-updated", reconnected);
    };
  }, [householdId]);
  async function action(work) {
    setBusy(true); setError("");
    try { await work(); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  async function personAction(value) {
    const saved = await sendMealAction({ type: "person", ...value });
    if (!saved) throw new Error(t("Personändringen kunde inte sparas lokalt."));
    setPlan(saved); setName(""); setForm(null);
    setTimeout(() => void refresh().catch(() => {}), 1000);
  }
  async function createInvite(preparedPersonId = null) {
    const value = await api(`${base}/invitations`, "POST", { role: inviteRole, preparedPersonId });
    setNewInvite(value); setForm(null); await refresh(); signalInvitationsChanged(status.accountId);
  }
  function chooseForm(next) {
    if (next === "create") setHouseholdName("");
    if (next === "invite") setNewInvite(null);
    setForm((current) => current === next ? null : next);
    setError("");
    setJoinError("");
    setJoinPreview(null);
  }
  async function checkJoinCode(event) {
    event.preventDefault();
    setBusy(true); setJoinError(""); setJoinPreview(null);
    try {
      setJoinPreview(await api(`/api/invitations/preview/${encodeURIComponent(code.trim().toUpperCase())}`));
    } catch (failure) { setJoinError(failure instanceof TypeError ? t("Kunde inte kontrollera koden. Kontrollera anslutningen och försök igen.") : failure.message); }
    finally { setBusy(false); }
  }
  async function acceptJoin() {
    setBusy(true); setJoinError("");
    try {
      const joined = await api("/api/invitations/accept", "POST", { code: code.trim().toUpperCase(), showPrevious: true, linkPersonConfirmed: false });
      localStorage.setItem(preferredHouseholdKey(status.accountId), joined.householdId);
      window.location.replace("/?plan=1");
    } catch (failure) { setJoinError(failure instanceof TypeError ? t("Kunde inte slutföra inbjudan. Kontrollera anslutningen och försök igen.") : failure.message); }
    finally { setBusy(false); }
  }
  function switchHousehold(id) {
    if (id === householdId) return;
    localStorage.setItem(preferredHouseholdKey(status.accountId), id);
    window.location.reload();
  }
  const people = (roster.people.length ? roster.people : (plan?.people || [])).map((person) => ({
    ...person, ...(roster.people.find((row) => row.id === person.id) || {}), name: person.name,
  })).filter((person) => !person.archivedAt);
  const copy = (value) => navigator.clipboard.writeText(value).catch(() => setError("Kunde inte kopiera."));

  return <main className="household-settings">
    <SettingsHeading title={t("Hushåll")} back={t("Inställningar")} onBack={onBack} />

    <section className="household-settings-panel">
      <h2>{t("Mina hushåll")}</h2>
      <div className="household-memberships">
        {(status.memberships || []).map((item) => <div className={`household-membership ${item.householdId === householdId ? "active" : ""}`} key={item.householdId}>
          <button type="button" className="household-membership-select" aria-current={item.householdId === householdId ? "true" : undefined}
            onClick={() => switchHousehold(item.householdId)}>
            <strong>{item.name}</strong><small>{t(roleName[item.role])}{item.householdId === householdId ? t(" · Aktivt") : ""}{!item.visible ? t(" · Dolt i växlaren") : ""}</small>
          </button>
          <DismissibleDetails className="household-action-menu">
            <summary aria-label={`${t("Åtgärder för")} ${item.name}`}><Ellipsis size={20} /></summary>
            <div><button type="button" disabled={busy} onClick={() => void action(async () => {
              await api(`/api/households/${item.householdId}/visibility`, "PATCH", { visible: !item.visible });
              window.location.reload();
            })}>{item.visible ? t("Dölj i växlaren") : t("Visa i växlaren")}</button></div>
          </DismissibleDetails>
        </div>)}
      </div>
      <div className="household-settings-actions">
        <button type="button" className="secondary" onClick={() => chooseForm("create")}><HousePlus size={18} /> {t("Skapa hushåll")}</button>
        <button type="button" className="secondary" onClick={() => chooseForm("join")}><LogIn size={18} /> {t("Gå med i hushåll")}</button>
      </div>
      {form === "create" && <form className="household-compact-form" onSubmit={(event) => { event.preventDefault(); void action(async () => {
        const created = await api("/api/households", "POST", { name: householdName });
        localStorage.setItem(preferredHouseholdKey(status.accountId), created.id);
        window.location.reload();
      }); }}>
        <label htmlFor="new-household-name">{t("Nytt hushållsnamn")}</label>
        <input id="new-household-name" value={householdName} onChange={(event) => setHouseholdName(event.target.value)} maxLength={80} required />
        <button className="primary" disabled={busy}>{t("Skapa")}</button>
      </form>}
      {form === "join" && <form className="household-compact-form" onSubmit={checkJoinCode}>
        <label htmlFor="household-join-code">{t("Inbjudningskod")}</label>
        <input id="household-join-code" value={code} onChange={(event) => { setCode(event.target.value.toUpperCase()); setJoinPreview(null); setJoinError(""); }} maxLength={6} required autoCapitalize="characters" />
        <button className="primary" disabled={busy}>{t("Gå med")}</button>
        {joinError && <p className="notice" role="alert">{joinError}</p>}
      </form>}
      {form === "join" && joinPreview && <section className="household-join-confirm" aria-labelledby="household-join-confirm-title">
        {joinPreview.alreadyMember ? <><h3 id="household-join-confirm-title">{t("Du är redan medlem i")} {joinPreview.householdName}</h3><p>{t("Inget medlemskap ändrades.")}</p></> : <>
          <h3 id="household-join-confirm-title">{t("Gå med i")} {joinPreview.householdName}?</h3>
          <p>{t("Du blir")} {t(roleName[joinPreview.role])?.toLowerCase() || joinPreview.role}{t(". Bekräfta för att skapa medlemskapet.")}</p>
          {joinPreview.preparedPersonId && <p>{t("Inbjudan föreslår en befintlig person. Kontot kopplas inte automatiskt.")}</p>}
          <button type="button" className="primary" disabled={busy} onClick={() => void acceptJoin()}>{t("Bekräfta och gå med")}</button>
        </>}
        <button type="button" className="secondary" onClick={() => setJoinPreview(null)}>{t("Avbryt")}</button>
        {joinError && <p className="notice" role="alert">{joinError}</p>}
      </section>}
    </section>

    <section className="household-settings-panel">
      <div className="household-section-heading">
        <div><p className="eyebrow">{t("Aktuellt hushåll")}</p><h2>{membership?.name}</h2></div>
        {isOwner && <button type="button" className="icon-button" aria-label={t("Ändra hushållets namn")} onClick={() => { setHouseholdName(membership.name); chooseForm("rename"); }}><Pencil size={17} /></button>}
      </div>
      {form === "rename" && <form className="household-compact-form" onSubmit={(event) => { event.preventDefault(); void action(async () => {
        await api(base, "PATCH", { name: householdName }); window.location.reload();
      }); }}>
        <label htmlFor="rename-household-name">{t("Hushållets namn")}</label>
        <input id="rename-household-name" value={householdName} onChange={(event) => setHouseholdName(event.target.value)} maxLength={80} required />
        <button className="primary" disabled={busy}>{t("Spara namn")}</button>
      </form>}
      <form className="household-servings-form" onSubmit={(event) => { event.preventDefault(); void action(async () => {
        const saved = await sendMealAction({ type: "settings", servings: Number(servings) });
        if (!saved) throw new Error(t("Portionsantalet kunde inte sparas lokalt."));
        setPlan(saved);
      }); }}>
        <label htmlFor="household-servings">{t("Standardportioner")}</label>
        <input id="household-servings" type="number" min="1" max="100" value={servings} onChange={(event) => setServings(event.target.value)} disabled={!plan} required />
        <button className="secondary" disabled={busy || !plan || Number(servings) === plan.settings?.servings}>{t("Spara")}</button>
      </form>
      <p className="household-settings-hint">{t("Gäller nya måltider och påverkas inte av antalet personer.")}</p>
    </section>

    <section className="household-settings-panel">
      <h2>{t("Personer i hushållet")}</h2>
      <div className="household-settings-list">
        {people.map((person) => <div className="household-settings-person" key={person.id}>
          <div><strong>{person.name}</strong><small>{person.role ? `${t(roleName[person.role])}${t(" · Eget konto")}` : person.linkedAccountId ? t("Eget konto · Ej aktiv medlem") : t("Utan konto")}</small></div>
          <DismissibleDetails className="household-action-menu"><summary aria-label={`${t("Åtgärder för")} ${person.name}`}><Ellipsis size={20} /></summary><div>
            <button type="button" onClick={() => setConfirmation({ title: dialogCopy.household.editPerson, inputLabel: dialogCopy.household.name, initialValue: person.name, confirmLabel: dialogCopy.household.save, onConfirm: (next) => { if (next.trim() !== person.name) void action(() => personAction({ operation: "rename", id: person.id, name: next.trim() })); } })}>{t("Redigera person")}</button>
            {!person.membershipId && <button type="button" onClick={() => void action(() => personAction({ operation: "archive", id: person.id }))}>{t("Ta bort från aktiv lista")}</button>}
            {!person.linkedAccountId && <button type="button" onClick={() => void action(async () => { await api(`${base}/people/${person.id}/link`, "POST", {}); window.location.reload(); })}>{t("Koppla mitt konto")}</button>}
            {person.linkOrigin === "selected" && person.membershipId && (person.linkedAccountId === status.accountId || isOwner) && <button type="button" onClick={() => void action(async () => { await api(`${base}/people/${person.id}/link`, "DELETE"); window.location.reload(); })}>{t("Ångra personkoppling")}</button>}
            {isOwner && person.membershipId && <button type="button" onClick={() => setAccountDetails(person)}>{t("Visa kontouppgifter")}</button>}
            {isOwner && !person.linkedAccountId && <button type="button" onClick={() => void action(() => createInvite(person.id))}>{t("Bjud in och föreslå koppling")}</button>}
            {isOwner && person.membershipId && <button type="button" onClick={() => void action(async () => { await api(`${base}/members/${person.membershipId}`, "PATCH", { role: person.role === "owner" ? "member" : "owner" }); window.location.reload(); })}>{t("Ändra behörighet")}</button>}
            {isOwner && person.membershipId && person.linkedAccountId !== status.accountId && <button type="button" onClick={() => setConfirmation({ title: dialogCopy.household.removeMemberTitle, body: dialogCopy.household.removePersonMember(person.accountName || person.name), confirmLabel: dialogCopy.household.removeMemberConfirm, destructive: true, onConfirm: () => void action(async () => { await api(`${base}/members/${person.membershipId}`, "DELETE"); await refresh(); }) })}>{t("Ta bort medlemskap")}</button>}
          </div></DismissibleDetails>
        </div>)}
      </div>
      <div className="household-settings-actions">
        <button type="button" className="secondary" onClick={() => chooseForm("person")}><Plus size={18} /> {t("Lägg till person")}</button>
        {isOwner && <button type="button" className="primary" onClick={() => chooseForm("invite")}><MailPlus size={18} /> {t("Bjud in")}</button>}
      </div>
      {form === "person" && <form className="household-compact-form" onSubmit={(event) => { event.preventDefault(); void action(() => personAction({ operation: "add", name })); }}>
        <label htmlFor="person-add-name">{t("Personens namn")}</label>
        <input id="person-add-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required />
        <button className="primary" disabled={busy}>{t("Lägg till")}</button>
      </form>}
      {form === "invite" && isOwner && <form className="household-compact-form" onSubmit={(event) => { event.preventDefault(); void action(() => createInvite()); }}>
        <label htmlFor="invite-role">{t("Avsedd medlemsroll")}</label>
        <select id="invite-role" value={inviteRole} onChange={(event) => setInviteRole(event.target.value)}><option value="member">{t("Medlem")}</option><option value="owner">{t("Ägare")}</option></select>
        <button className="primary" disabled={busy}>{t("Skapa inbjudan")}</button>
      </form>}
      {newInvite && <div className="household-invite-result">
        <p>{t("Inbjudan till")} <strong>{newInvite.householdName}</strong> {t("gäller i 24 timmar och kan användas en gång.")}</p>
        <code>{newInvite.code}</code>
        <div className="household-settings-actions">
          <button type="button" className="secondary" onClick={() => void copy(newInvite.code)}>{t("Kopiera kod")}</button>
          <button type="button" className="secondary" onClick={() => void copy(newInvite.link)}>{t("Kopiera länk")}</button>
          {navigator.share && <button type="button" className="secondary" onClick={() => void navigator.share({ url: newInvite.link, text: `${t("Inbjudan till")} ${newInvite.householdName}` })}>{t("Dela")}</button>}
        </div>
      </div>}
      {isOwner && invites.length > 0 && <details className="household-active-invites"><summary>{t("Aktiva inbjudningar (")}{invites.length})</summary>
        {invites.map((item) => <div key={item.id}>{t(roleName[item.role])} {t("· giltig till")} {new Date(item.expiresAt).toLocaleString(document.documentElement.lang === "es" ? "es" : "sv-SE")}
          <button type="button" className="text-button" onClick={() => void action(async () => { await api(`${base}/invitations/${item.id}`, "DELETE"); await refresh(); signalInvitationsChanged(status.accountId); })}>{t("Återkalla")}</button>
        </div>)}
      </details>}
    </section>

    <section className="household-settings-panel household-danger-zone">
      <h2>{t("Lämna eller avsluta hushåll")}</h2>
      <div className="household-settings-actions">
        <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmation({ title: dialogCopy.household.leaveTitle(membership?.name), body: dialogCopy.household.leaveBody, confirmLabel: dialogCopy.household.leaveConfirm, destructive: true, onConfirm: () => void action(async () => { await api(`${base}/membership`, "DELETE"); window.location.replace("/?plan=1"); }) })}>{t("Lämna hushållet")}</button>
        {isOwner && <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmation({ title: dialogCopy.household.closeTitle(membership?.name), body: dialogCopy.household.closeBody, inputLabel: dialogCopy.household.closeInput, matchValue: membership?.name, confirmLabel: dialogCopy.household.closeConfirm, destructive: true, onConfirm: (value) => void action(async () => { await api(`${base}/close`, "POST", { confirmation: value.trim() }); window.location.replace("/?plan=1"); }) })}>{t("Avsluta hushållet")}</button>}
      </div>
    </section>
    {accountDetails && <MatrikDialog title={t("Kontouppgifter")} confirmLabel={t("Stäng")} showCancel={false} onCancel={() => setAccountDetails(null)} onConfirm={() => setAccountDetails(null)}>
      <dl className="household-account-details">
        <div><dt>{t("Visningsnamn")}</dt><dd>{accountDetails.accountName || accountDetails.name}</dd></div>
        {accountDetails.email && <div><dt>{t("E-post")}</dt><dd>{accountDetails.email}</dd></div>}
        {(accountDetails.googleLogin || accountDetails.emailLogin) && <div><dt>{t("Inloggningsmetod")}</dt><dd>{[accountDetails.googleLogin && "Google", accountDetails.emailLogin && t("E-post")].filter(Boolean).join(", ")}</dd></div>}
        {accountDetails.joinedAt && <div><dt>{t("Anslöt till hushållet")}</dt><dd>{new Date(accountDetails.joinedAt).toLocaleDateString(document.documentElement.lang === "es" ? "es" : "sv-SE")}</dd></div>}
      </dl>
    </MatrikDialog>}
    {error && <p className="notice" role="alert">{error}</p>}
    {confirmation && <MatrikDialog title={confirmation.title} confirmLabel={confirmation.confirmLabel} destructive={confirmation.destructive} inputLabel={confirmation.inputLabel} initialValue={confirmation.initialValue} matchValue={confirmation.matchValue} onCancel={() => setConfirmation(null)} onConfirm={(value) => { setConfirmation(null); confirmation.onConfirm(value); }}>{confirmation.body && <p>{confirmation.body}</p>}</MatrikDialog>}
  </main>;
}
