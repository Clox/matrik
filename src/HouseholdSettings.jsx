import React, { useEffect, useState } from "react";
import { currentMealPlan, sendMealAction } from "./meal-plan-actions.js";
import AccountSettings from "./AccountSettings.jsx";

const roleName = { owner: "Ägare", member: "Medlem", limited: "Begränsad medlem" };

export default function HouseholdSettings({ status, householdId, onBack }) {
  const membership = status.memberships?.find((item) => item.householdId === householdId);
  const isOwner = membership?.role === "owner";
  const [roster, setRoster] = useState({ people: [], unlinkedMembers: [] });
  const [plan, setPlan] = useState(currentMealPlan());
  const [invites, setInvites] = useState([]);
  const [newInvite, setNewInvite] = useState(null);
  const [inviteRole, setInviteRole] = useState("member");
  const [name, setName] = useState("");
  const [servings, setServings] = useState(String(currentMealPlan()?.settings?.servings || 4));
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function api(url, method = "GET", body) {
    const response = await fetch(url, {
      method, headers: body ? { "Content-Type":"application/json", "x-matrik-csrf":status.csrf } :
        method !== "GET" ? { "x-matrik-csrf":status.csrf } : {},
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(value.error || `Fel ${response.status}`);
    return value;
  }
  const base = `/api/households/${householdId}`;
  const refresh = async () => {
    const [people, invitations] = await Promise.all([
      api(`${base}/people`), isOwner ? api(`${base}/invitations`) : [],
    ]);
    setRoster(people); setInvites(invitations);
  };
  useEffect(() => {
    let active = true;
    const changed = (event) => { if (active) { setPlan(event.detail); setServings(String(event.detail.settings?.servings || 4)); } };
    const reconnected = () => { void refresh().then(() => { if (active) setError(""); }).catch(() => {}); };
    window.addEventListener("matrik:plan-changed", changed);
    window.addEventListener("online", reconnected);
    void refresh().catch((failure) => { if (active && navigator.onLine) setError(failure.message); });
    return () => { active=false; window.removeEventListener("matrik:plan-changed", changed); window.removeEventListener("online", reconnected); };
  }, [householdId]);
  async function action(work) {
    setBusy(true); setError("");
    try { await work(); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  async function personAction(value) {
    const saved = await sendMealAction({ type:"person", ...value });
    if (!saved) throw new Error("Personändringen kunde inte sparas lokalt.");
    setPlan(saved);
    setName("");
    setTimeout(() => void refresh().catch(() => {}), 1000);
  }
  async function createInvite(preparedPersonId = null) {
    const value = await api(`${base}/invitations`, "POST", { role:inviteRole, preparedPersonId });
    setNewInvite(value); await refresh();
  }
  const people = (plan?.people || roster.people).map((person) => ({
    ...person, ...(roster.people.find((row) => row.id === person.id) || {}),
    name: person.name,
  }));
  const link = (value) => navigator.clipboard.writeText(value).catch(() => setError("Kunde inte kopiera."));
  return <main className="household-settings">
    <button className="secondary" onClick={onBack}>← Tillbaka</button>
    <h1>Hushåll</h1>
    <AccountSettings status={status} />
    <h2>Mina hushåll</h2>
    <p>Dolda hushåll finns kvar här och kan visas igen när som helst.</p>
    <div className="household-settings-list">
      {(status.memberships || []).map((item) => <label key={item.householdId}>
        <input type="checkbox" checked={item.visible} disabled={busy}
          onChange={(event) => void action(async () => {
            await api(`/api/households/${item.householdId}/visibility`, "PATCH", {visible:event.target.checked});
            window.location.reload();
          })} />
        <span>{item.name} · {roleName[item.role]}</span>
      </label>)}
    </div>
    <form onSubmit={(event) => { event.preventDefault(); location.href=`/join/${code.trim().toUpperCase()}`; }}>
      <label htmlFor="household-join-code">Gå med i ett annat hushåll med kod</label>
      <input id="household-join-code" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} maxLength={6} required />
      <button className="secondary">Kontrollera kod</button>
    </form>
    <h2>Standardportioner</h2>
    <p>Standardantalet gäller nya måltider och påverkas inte av antalet personer.</p>
    <form onSubmit={(event) => { event.preventDefault(); void action(async () => {
      const saved = await sendMealAction({type:"settings",servings:Number(servings)});
      if (!saved) throw new Error("Portionsantalet kunde inte sparas lokalt.");
      setPlan(saved);
    }); }}>
      <label htmlFor="household-servings">Antal portioner</label>
      <input id="household-servings" type="number" min="1" max="100" value={servings} onChange={(event) => setServings(event.target.value)} required />
      <button className="secondary" disabled={busy || Number(servings) === plan?.settings?.servings}>Spara</button>
    </form>
    <h2>Personer i hushållet</h2>
    <form onSubmit={(event) => { event.preventDefault(); void action(() => personAction({operation:"add",name})); }}>
      <label htmlFor="person-add-name">Namn</label>
      <input id="person-add-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required />
      <button className="secondary" disabled={busy}>Lägg till person</button>
    </form>
    <div className="household-settings-list">
      {people.filter((item) => !item.archivedAt).map((person) => <div className="household-settings-person" key={person.id}>
        <div><strong>{person.name}</strong><small>{person.role ? `${roleName[person.role]} · Eget konto` : person.linkedAccountId ? "Eget konto · Ej aktiv medlem" : "Utan konto"}</small></div>
        <details><summary>Åtgärder</summary>
          <button onClick={() => void action(async () => {
            const next = prompt("Nytt namn", person.name);
            if (next && next.trim() !== person.name) await personAction({operation:"rename",id:person.id,name:next});
          })}>Redigera person</button>
          <button onClick={() => void action(() => personAction({operation:"archive",id:person.id}))}>Ta bort från aktiv lista</button>
          {!person.linkedAccountId && <button onClick={() => void action(async () => { await api(`${base}/people/${person.id}/link`, "POST", {}); await refresh(); })}>Koppla mitt konto till personen</button>}
          {person.linkedAccountId === status.accountId && <button onClick={() => void action(async () => { await api(`${base}/people/${person.id}/link`, "DELETE"); await refresh(); })}>Koppla loss mitt konto</button>}
          {isOwner && !person.linkedAccountId && <button onClick={() => void action(() => createInvite(person.id))}>Bjud in och föreslå personkoppling</button>}
          {isOwner && person.membershipId && <button onClick={() => void action(async () => { await api(`${base}/members/${person.membershipId}`, "PATCH", {role:person.role === "owner" ? "member" : "owner"}); window.location.reload(); })}>Ändra medlemsbehörighet</button>}
          {isOwner && person.membershipId && person.linkedAccountId !== status.accountId && <button onClick={() => void action(async () => {
            if (!confirm(`Avsluta medlemskapet för ${person.accountName || person.name}? Personposten och omdömena bevaras.`)) return;
            await api(`${base}/members/${person.membershipId}`, "DELETE"); await refresh();
          })}>Ta bort medlemskap</button>}
        </details>
      </div>)}
      {roster.unlinkedMembers.map((member) => <div className="household-settings-person" key={member.membershipId}>
        <div><strong>{member.name}</strong><small>{roleName[member.role]} · Eget konto · Ingen personpost kopplad</small></div>
        {isOwner && <details><summary>Åtgärder</summary>
          <button onClick={() => void action(async () => { await api(`${base}/members/${member.membershipId}`, "PATCH", {role:member.role === "owner" ? "member" : "owner"}); window.location.reload(); })}>Ändra behörighet</button>
          {member.accountId !== status.accountId && <button onClick={() => void action(async () => {
            if (!confirm(`Avsluta medlemskapet för ${member.name}?`)) return;
            await api(`${base}/members/${member.membershipId}`, "DELETE"); await refresh();
          })}>Ta bort medlemskap</button>}
        </details>}
      </div>)}
    </div>
    {isOwner && <>
      <h2>Bjud in</h2>
      <label htmlFor="invite-role">Avsedd medlemsroll</label>
      <select id="invite-role" value={inviteRole} onChange={(event) => setInviteRole(event.target.value)}><option value="member">Medlem</option><option value="owner">Ägare</option></select>
      <button className="primary" disabled={busy} onClick={() => void action(() => createInvite())}>Bjud in</button>
      {newInvite && <div className="household-invite-result">
        <p>Inbjudan till <strong>{newInvite.householdName}</strong> gäller i 24 timmar och kan användas en gång.</p>
        <code>{newInvite.code}</code>
        <button className="secondary" onClick={() => void link(newInvite.code)}>Kopiera kod</button>
        <button className="secondary" onClick={() => void link(newInvite.link)}>Kopiera länk</button>
        {navigator.share && <button className="secondary" onClick={() => void navigator.share({url:newInvite.link,text:`Inbjudan till ${newInvite.householdName}`})}>Dela</button>}
        <p>Kontaktuppgiften du använder för delning behöver inte matcha mottagarens Google-konto.</p>
      </div>}
      {invites.length > 0 && <div><h3>Aktiva inbjudningar</h3>{invites.map((item) => <p key={item.id}>
        {roleName[item.role]} · giltig till {new Date(item.expiresAt).toLocaleString("sv-SE")}
        <button className="secondary" onClick={() => void action(async () => { await api(`${base}/invitations/${item.id}`,"DELETE"); await refresh(); })}>Återkalla</button>
      </p>)}</div>}
    </>}
    <h2>Lämna hushållet</h2>
    <p>Du förlorar åtkomst till hushållets planering och historik. Personposter och omdömen finns kvar.</p>
    <button className="secondary" disabled={busy} onClick={() => void action(async () => {
      if (!confirm(`Lämna ${membership?.name}?`)) return;
      await api(`${base}/membership`, "DELETE"); window.location.replace("/?plan=1");
    })}>Lämna hushållet</button>
    {isOwner && <button className="secondary" disabled={busy} onClick={() => void action(async () => {
      const confirmation = prompt(`Avsluta hushållet ${membership?.name}? Skriv namnet exakt för att bekräfta.`);
      if (!confirmation) return;
      await api(`${base}/close`, "POST", {confirmation}); window.location.replace("/?plan=1");
    })}>Avsluta hushållet</button>}
    {error && <p className="notice" role="alert">{error}</p>}
  </main>;
}
