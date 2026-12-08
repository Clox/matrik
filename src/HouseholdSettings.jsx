import React, { useEffect, useState } from "react";
import { ArrowLeft, Ellipsis, HousePlus, LogIn, MailPlus, Pencil, Plus } from "lucide-react";
import { currentMealPlan, sendMealAction } from "./meal-plan-actions.js";
import { preferredHouseholdKey } from "./household-context.js";
import MatrikDialog from "./MatrikDialog.jsx";
import { dialogCopy } from "./dialog-copy.js";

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
  const base = `/api/households/${householdId}`;

  async function api(url, method = "GET", body) {
    const response = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json", "x-matrik-csrf": status.csrf } :
        method !== "GET" ? { "x-matrik-csrf": status.csrf } : {},
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(value.error || `Fel ${response.status}`);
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
    void refresh().catch((failure) => { if (active && navigator.onLine) setError(failure.message); });
    return () => {
      active = false;
      window.removeEventListener("matrik:plan-changed", changed);
      window.removeEventListener("online", reconnected);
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
    if (!saved) throw new Error("Personändringen kunde inte sparas lokalt.");
    setPlan(saved); setName(""); setForm(null);
    setTimeout(() => void refresh().catch(() => {}), 1000);
  }
  async function createInvite(preparedPersonId = null) {
    const value = await api(`${base}/invitations`, "POST", { role: inviteRole, preparedPersonId });
    setNewInvite(value); setForm(null); await refresh();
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
    } catch (failure) { setJoinError(failure instanceof TypeError ? "Kunde inte kontrollera koden. Kontrollera anslutningen och försök igen." : failure.message); }
    finally { setBusy(false); }
  }
  async function acceptJoin() {
    setBusy(true); setJoinError("");
    try {
      const joined = await api("/api/invitations/accept", "POST", { code: code.trim().toUpperCase(), showPrevious: true, linkPersonConfirmed: false });
      localStorage.setItem(preferredHouseholdKey(status.accountId), joined.householdId);
      window.location.replace("/?plan=1");
    } catch (failure) { setJoinError(failure instanceof TypeError ? "Kunde inte slutföra inbjudan. Kontrollera anslutningen och försök igen." : failure.message); }
    finally { setBusy(false); }
  }
  function switchHousehold(id) {
    if (id === householdId) return;
    localStorage.setItem(preferredHouseholdKey(status.accountId), id);
    window.location.reload();
  }
  const people = (plan?.people || roster.people).map((person) => ({
    ...person, ...(roster.people.find((row) => row.id === person.id) || {}), name: person.name,
  })).filter((person) => !person.archivedAt);
  const copy = (value) => navigator.clipboard.writeText(value).catch(() => setError("Kunde inte kopiera."));

  return <main className="household-settings">
    <button type="button" className="secondary app-back-button" onClick={onBack}><ArrowLeft size={17} aria-hidden="true" /> Inställningar</button>
    <h1>Hushåll</h1>

    <section className="household-settings-panel">
      <h2>Mina hushåll</h2>
      <div className="household-memberships">
        {(status.memberships || []).map((item) => <div className={`household-membership ${item.householdId === householdId ? "active" : ""}`} key={item.householdId}>
          <button type="button" className="household-membership-select" aria-current={item.householdId === householdId ? "true" : undefined}
            onClick={() => switchHousehold(item.householdId)}>
            <strong>{item.name}</strong><small>{roleName[item.role]}{item.householdId === householdId ? " · Aktivt" : ""}{!item.visible ? " · Dolt i växlaren" : ""}</small>
          </button>
          <details className="household-action-menu">
            <summary aria-label={`Åtgärder för ${item.name}`}><Ellipsis size={20} /></summary>
            <div><button type="button" disabled={busy} onClick={() => void action(async () => {
              await api(`/api/households/${item.householdId}/visibility`, "PATCH", { visible: !item.visible });
              window.location.reload();
            })}>{item.visible ? "Dölj i växlaren" : "Visa i växlaren"}</button></div>
          </details>
        </div>)}
      </div>
      <div className="household-settings-actions">
        <button type="button" className="secondary" onClick={() => chooseForm("create")}><HousePlus size={18} /> Skapa hushåll</button>
        <button type="button" className="secondary" onClick={() => chooseForm("join")}><LogIn size={18} /> Gå med i hushåll</button>
      </div>
      {form === "create" && <form className="household-compact-form" onSubmit={(event) => { event.preventDefault(); void action(async () => {
        const created = await api("/api/households", "POST", { name: householdName });
        localStorage.setItem(preferredHouseholdKey(status.accountId), created.id);
        window.location.reload();
      }); }}>
        <label htmlFor="new-household-name">Nytt hushållsnamn</label>
        <input id="new-household-name" value={householdName} onChange={(event) => setHouseholdName(event.target.value)} maxLength={80} required />
        <button className="primary" disabled={busy}>Skapa</button>
      </form>}
      {form === "join" && <form className="household-compact-form" onSubmit={checkJoinCode}>
        <label htmlFor="household-join-code">Inbjudningskod</label>
        <input id="household-join-code" value={code} onChange={(event) => { setCode(event.target.value.toUpperCase()); setJoinPreview(null); setJoinError(""); }} maxLength={6} required autoCapitalize="characters" />
        <button className="primary" disabled={busy}>Gå med</button>
        {joinError && <p className="notice" role="alert">{joinError}</p>}
      </form>}
      {form === "join" && joinPreview && <section className="household-join-confirm" aria-labelledby="household-join-confirm-title">
        {joinPreview.alreadyMember ? <><h3 id="household-join-confirm-title">Du är redan medlem i {joinPreview.householdName}</h3><p>Inget medlemskap ändrades.</p></> : <>
          <h3 id="household-join-confirm-title">Gå med i {joinPreview.householdName}?</h3>
          <p>Du blir {roleName[joinPreview.role]?.toLowerCase() || joinPreview.role}. Bekräfta för att skapa medlemskapet.</p>
          {joinPreview.preparedPersonId && <p>Inbjudan föreslår en befintlig personpost. Den kopplas inte automatiskt.</p>}
          <button type="button" className="primary" disabled={busy} onClick={() => void acceptJoin()}>Bekräfta och gå med</button>
        </>}
        <button type="button" className="secondary" onClick={() => setJoinPreview(null)}>Avbryt</button>
        {joinError && <p className="notice" role="alert">{joinError}</p>}
      </section>}
    </section>

    <section className="household-settings-panel">
      <div className="household-section-heading">
        <div><p className="eyebrow">Aktuellt hushåll</p><h2>{membership?.name}</h2></div>
        {isOwner && <button type="button" className="icon-button" aria-label="Ändra hushållets namn" onClick={() => { setHouseholdName(membership.name); chooseForm("rename"); }}><Pencil size={17} /></button>}
      </div>
      {form === "rename" && <form className="household-compact-form" onSubmit={(event) => { event.preventDefault(); void action(async () => {
        await api(base, "PATCH", { name: householdName }); window.location.reload();
      }); }}>
        <label htmlFor="rename-household-name">Hushållets namn</label>
        <input id="rename-household-name" value={householdName} onChange={(event) => setHouseholdName(event.target.value)} maxLength={80} required />
        <button className="primary" disabled={busy}>Spara namn</button>
      </form>}
      <form className="household-servings-form" onSubmit={(event) => { event.preventDefault(); void action(async () => {
        const saved = await sendMealAction({ type: "settings", servings: Number(servings) });
        if (!saved) throw new Error("Portionsantalet kunde inte sparas lokalt.");
        setPlan(saved);
      }); }}>
        <label htmlFor="household-servings">Standardportioner</label>
        <input id="household-servings" type="number" min="1" max="100" value={servings} onChange={(event) => setServings(event.target.value)} disabled={!plan} required />
        <button className="secondary" disabled={busy || !plan || Number(servings) === plan.settings?.servings}>Spara</button>
      </form>
      <p className="household-settings-hint">Gäller nya måltider och påverkas inte av antalet personer.</p>
    </section>

    <section className="household-settings-panel">
      <h2>Personer i hushållet</h2>
      <div className="household-settings-list">
        {people.map((person) => <div className="household-settings-person" key={person.id}>
          <div><strong>{person.name}</strong><small>{person.role ? `${roleName[person.role]} · Eget konto` : person.linkedAccountId ? "Eget konto · Ej aktiv medlem" : "Utan konto"}</small></div>
          <details className="household-action-menu"><summary aria-label={`Åtgärder för ${person.name}`}><Ellipsis size={20} /></summary><div>
            <button type="button" onClick={() => setConfirmation({ title: dialogCopy.household.editPerson, inputLabel: dialogCopy.household.name, initialValue: person.name, confirmLabel: dialogCopy.household.save, onConfirm: (next) => { if (next.trim() !== person.name) void action(() => personAction({ operation: "rename", id: person.id, name: next.trim() })); } })}>Redigera person</button>
            <button type="button" onClick={() => void action(() => personAction({ operation: "archive", id: person.id }))}>Ta bort från aktiv lista</button>
            {!person.linkedAccountId && <button type="button" onClick={() => void action(async () => { await api(`${base}/people/${person.id}/link`, "POST", {}); await refresh(); })}>Koppla mitt konto</button>}
            {person.linkedAccountId === status.accountId && <button type="button" onClick={() => void action(async () => { await api(`${base}/people/${person.id}/link`, "DELETE"); await refresh(); })}>Koppla loss mitt konto</button>}
            {isOwner && !person.linkedAccountId && <button type="button" onClick={() => void action(() => createInvite(person.id))}>Bjud in och föreslå koppling</button>}
            {isOwner && person.membershipId && <button type="button" onClick={() => void action(async () => { await api(`${base}/members/${person.membershipId}`, "PATCH", { role: person.role === "owner" ? "member" : "owner" }); window.location.reload(); })}>Ändra behörighet</button>}
            {isOwner && person.membershipId && person.linkedAccountId !== status.accountId && <button type="button" onClick={() => setConfirmation({ title: dialogCopy.household.removeMemberTitle, body: dialogCopy.household.removePersonMember(person.accountName || person.name), confirmLabel: dialogCopy.household.removeMemberConfirm, destructive: true, onConfirm: () => void action(async () => { await api(`${base}/members/${person.membershipId}`, "DELETE"); await refresh(); }) })}>Ta bort medlemskap</button>}
          </div></details>
        </div>)}
        {roster.unlinkedMembers.map((member) => <div className="household-settings-person" key={member.membershipId}>
          <div><strong>{member.name}</strong><small>{roleName[member.role]} · Eget konto · Ingen personpost kopplad</small></div>
          {isOwner && <details className="household-action-menu"><summary aria-label={`Åtgärder för ${member.name}`}><Ellipsis size={20} /></summary><div>
            <button type="button" onClick={() => void action(async () => { await api(`${base}/members/${member.membershipId}`, "PATCH", { role: member.role === "owner" ? "member" : "owner" }); window.location.reload(); })}>Ändra behörighet</button>
            {member.accountId !== status.accountId && <button type="button" onClick={() => setConfirmation({ title: dialogCopy.household.removeMemberTitle, body: dialogCopy.household.removeUnlinkedMember(member.name), confirmLabel: dialogCopy.household.removeMemberConfirm, destructive: true, onConfirm: () => void action(async () => { await api(`${base}/members/${member.membershipId}`, "DELETE"); await refresh(); }) })}>Ta bort medlemskap</button>}
          </div></details>}
        </div>)}
      </div>
      <div className="household-settings-actions">
        <button type="button" className="secondary" onClick={() => chooseForm("person")}><Plus size={18} /> Lägg till person</button>
        {isOwner && <button type="button" className="primary" onClick={() => chooseForm("invite")}><MailPlus size={18} /> Bjud in</button>}
      </div>
      {form === "person" && <form className="household-compact-form" onSubmit={(event) => { event.preventDefault(); void action(() => personAction({ operation: "add", name })); }}>
        <label htmlFor="person-add-name">Personens namn</label>
        <input id="person-add-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required />
        <button className="primary" disabled={busy}>Lägg till</button>
      </form>}
      {form === "invite" && isOwner && <form className="household-compact-form" onSubmit={(event) => { event.preventDefault(); void action(() => createInvite()); }}>
        <label htmlFor="invite-role">Avsedd medlemsroll</label>
        <select id="invite-role" value={inviteRole} onChange={(event) => setInviteRole(event.target.value)}><option value="member">Medlem</option><option value="owner">Ägare</option></select>
        <button className="primary" disabled={busy}>Skapa inbjudan</button>
      </form>}
      {newInvite && <div className="household-invite-result">
        <p>Inbjudan till <strong>{newInvite.householdName}</strong> gäller i 24 timmar och kan användas en gång.</p>
        <code>{newInvite.code}</code>
        <div className="household-settings-actions">
          <button type="button" className="secondary" onClick={() => void copy(newInvite.code)}>Kopiera kod</button>
          <button type="button" className="secondary" onClick={() => void copy(newInvite.link)}>Kopiera länk</button>
          {navigator.share && <button type="button" className="secondary" onClick={() => void navigator.share({ url: newInvite.link, text: `Inbjudan till ${newInvite.householdName}` })}>Dela</button>}
        </div>
      </div>}
      {isOwner && invites.length > 0 && <details className="household-active-invites"><summary>Aktiva inbjudningar ({invites.length})</summary>
        {invites.map((item) => <div key={item.id}>{roleName[item.role]} · giltig till {new Date(item.expiresAt).toLocaleString("sv-SE")}
          <button type="button" className="text-button" onClick={() => void action(async () => { await api(`${base}/invitations/${item.id}`, "DELETE"); await refresh(); })}>Återkalla</button>
        </div>)}
      </details>}
    </section>

    <section className="household-settings-panel household-danger-zone">
      <h2>Lämna eller avsluta hushåll</h2>
      <div className="household-settings-actions">
        <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmation({ title: dialogCopy.household.leaveTitle(membership?.name), body: dialogCopy.household.leaveBody, confirmLabel: dialogCopy.household.leaveConfirm, destructive: true, onConfirm: () => void action(async () => { await api(`${base}/membership`, "DELETE"); window.location.replace("/?plan=1"); }) })}>Lämna hushållet</button>
        {isOwner && <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmation({ title: dialogCopy.household.closeTitle(membership?.name), body: dialogCopy.household.closeBody, inputLabel: dialogCopy.household.closeInput, matchValue: membership?.name, confirmLabel: dialogCopy.household.closeConfirm, destructive: true, onConfirm: (value) => void action(async () => { await api(`${base}/close`, "POST", { confirmation: value.trim() }); window.location.replace("/?plan=1"); }) })}>Avsluta hushållet</button>}
      </div>
    </section>
    {error && <p className="notice" role="alert">{error}</p>}
    {confirmation && <MatrikDialog title={confirmation.title} confirmLabel={confirmation.confirmLabel} destructive={confirmation.destructive} inputLabel={confirmation.inputLabel} initialValue={confirmation.initialValue} matchValue={confirmation.matchValue} onCancel={() => setConfirmation(null)} onConfirm={(value) => { setConfirmation(null); confirmation.onConfirm(value); }}>{confirmation.body && <p>{confirmation.body}</p>}</MatrikDialog>}
  </main>;
}
