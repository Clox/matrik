import React, { useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export default function LoginMethods({ status }) {
  const [methods, setMethods] = useState(null);
  const [password, setPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [show, setShow] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    const response = await fetch("/api/account/login-methods", { cache: "no-store" });
    if (response.ok) setMethods(await response.json());
  }
  useEffect(() => { void load(); }, []);
  async function request(url, method, body) {
    const response = await fetch(url, { method, headers: { "Content-Type": "application/json", "x-matrik-csrf": status.csrf }, body: JSON.stringify(body) });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(value.error || `Fel ${response.status}`);
    return value;
  }
  async function savePassword(event) {
    event.preventDefault(); setBusy(true); setMessage("");
    try { await request("/api/account/password", "POST", { password, currentPassword });
      setPassword(""); setCurrentPassword(""); setMessage("Lösenordet är sparat."); await load();
    } catch (error) { setMessage(error.message); } finally { setBusy(false); }
  }
  async function remove(method) {
    setBusy(true); setMessage("");
    try { await request(`/api/account/login-methods/${method}`, "DELETE", { currentPassword });
      setCurrentPassword(""); setMessage("Inloggningsmetoden är borttagen."); await load();
    } catch (error) { setMessage(error.message); } finally { setBusy(false); }
  }
  async function connectGoogle() {
    setBusy(true); setMessage("");
    try {
      if (methods.password) await request("/api/account/reauth", "POST", { password: currentPassword });
      window.location.assign("/auth/login?link=1");
    } catch (error) { setMessage(error.message); setBusy(false); }
  }
  if (!methods) return null;
  return <section className="login-methods">
    <h3>Inloggningsmetoder</h3>
    <p>Google: {methods.google ? "Aktiverad" : "Inte kopplad"} · E-post och lösenord: {methods.password ? "Aktiverad" : "Inte aktiverad"}</p>
    {methods.email && <p className="login-methods-email">E-postadress: {methods.email}</p>}
    <form onSubmit={savePassword}>
      {methods.password && <><label htmlFor="login-current">Nuvarande lösenord</label><input id="login-current" type={show ? "text" : "password"} autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required /></>}
      {!methods.password && !methods.google && null}
      <label htmlFor="login-new">{methods.password ? "Nytt lösenord" : "Lägg till lösenord"}</label>
      <div className="auth-password"><input id="login-new" type={show ? "text" : "password"} autoComplete="new-password" minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} required /><button className="auth-show-password" type="button" onClick={() => setShow(!show)} aria-label={show ? "Dölj lösenord" : "Visa lösenord"}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
      <button className="secondary" disabled={busy}>{methods.password ? "Ändra lösenord" : "Lägg till lösenord"}</button>
    </form>
    {methods.google && !methods.password && <p><a href="/auth/login?return=%2F%3Fsettings%3Dkonto">Bekräfta med Google</a> innan du lägger till lösenord om din inloggning är äldre än fem minuter.</p>}
    {!methods.google && <div className="login-methods-actions"><label htmlFor="google-confirm">Bekräfta lösenord för att koppla Google</label><input id="google-confirm" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} /><button className="secondary" type="button" disabled={busy || !currentPassword} onClick={connectGoogle}>Koppla Google-konto</button></div>}
    {methods.google && methods.password && <div className="login-methods-actions"><button className="secondary" type="button" disabled={busy || !currentPassword} onClick={() => remove("google")}>Ta bort Google</button><button className="secondary" type="button" disabled={busy || !currentPassword} onClick={() => remove("password")}>Ta bort lösenord</button></div>}
    {message && <p role="status">{message}</p>}
  </section>;
}
