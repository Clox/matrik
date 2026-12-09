import { t } from "./language.jsx";
import React, { useEffect, useState } from "react";
import { Eye, EyeOff, KeyRound, Mail } from "lucide-react";

export default function LoginMethods({ status }) {
  const [methods, setMethods] = useState(null);
  const [action, setAction] = useState(null);
  const [password, setPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [show, setShow] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmGoogle, setConfirmGoogle] = useState(false);
  async function load() {
    const response = await fetch("/api/account/login-methods", { cache: "no-store" });
    if (response.ok) setMethods(await response.json());
  }
  useEffect(() => {
    void load();
    const params = new URLSearchParams(location.search);
    const result = params.get("reauth");
    if (result) {
      if (result === "success") { setAction("password"); setMessage("Identiteten är bekräftad. Ange ett nytt lösenord."); }
      else setMessage(result === "cancelled" ? "Google-verifieringen avbröts."
        : result === "wrong_account" ? "Du valde ett annat Google-konto än det som är kopplat till Matrik. Försök igen."
        : result === "not_fresh" ? "Google kunde inte bekräfta en ny inloggning. Försök igen eller kontakta den som sköter Matrik."
        : "Google-verifieringen misslyckades. Kontrollera att du valde rätt konto och försök igen.");
      params.delete("reauth"); history.replaceState(history.state, "", `${location.pathname}?${params.toString()}${location.hash}`);
    }
  }, []);
  async function request(url, method, body) {
    const response = await fetch(url, { method, headers: { "Content-Type": "application/json", "x-matrik-csrf": status.csrf }, body: JSON.stringify(body) });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) { const error = new Error(value.error || `Fel ${response.status}`); error.code = value.code; throw error; }
    return value;
  }
  function chooseAction(next) {
    setMessage(""); setCurrentPassword(""); setPassword("");
    if (next === "password" && methods.googleReauthRequired) { setConfirmGoogle(true); return; }
    setAction(next);
  }
  async function savePassword(event) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      await request("/api/account/password", "POST", { password, currentPassword });
      setPassword(""); setCurrentPassword(""); setAction(null);
      setMessage("Lösenordet är sparat."); await load();
    } catch (error) {
      if (error.code === "GOOGLE_REAUTH_REQUIRED") setConfirmGoogle(true);
      setMessage(error.message);
    } finally { setBusy(false); }
  }
  async function remove(method) {
    setBusy(true); setMessage("");
    try {
      await request(`/api/account/login-methods/${method}`, "DELETE", { currentPassword });
      setCurrentPassword(""); setAction(null);
      setMessage("Inloggningsmetoden är borttagen."); await load();
    } catch (error) { setMessage(error.message); } finally { setBusy(false); }
  }
  async function connectGoogle(event) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      await request("/api/account/reauth", "POST", { password: currentPassword });
      location.assign("/auth/login?link=1");
    } catch (error) { setMessage(error.message); setBusy(false); }
  }
  if (!methods) return null;
  const both = methods.google && methods.password;
  return <section className="login-methods">
    <h3>{t("Inloggningsmetoder")}</h3>
    <div className="login-method-row">
      <img src="/google-g.png" alt="" width="24" height="24" />
      <div className="login-method-info"><strong>Google</strong><small>{methods.google ? t("Kopplad") : t("Inte kopplad")}{methods.google && methods.email ? ` · ${methods.email}` : ""}</small></div>
      <div className="login-method-buttons">{methods.google ? both && <button className="secondary" type="button" onClick={() => chooseAction("remove-google")}>{t("Ta bort")}</button>
        : <button className="secondary" type="button" onClick={() => chooseAction("connect-google")}>{t("Koppla")}</button>}</div>
    </div>
    <div className="login-method-row">
      <Mail size={24} aria-hidden="true" />
      <div className="login-method-info"><strong>{t("E-post och lösenord")}</strong><small>{methods.password ? t("Aktiverad") : t("Inte aktiverad")}{methods.password && methods.email ? ` · ${methods.email}` : ""}</small></div>
      <div className="login-method-buttons"><button className="secondary" type="button" onClick={() => chooseAction("password")}>{methods.password ? t("Ändra") : t("Lägg till")}</button>
        {both && <button className="secondary" type="button" onClick={() => chooseAction("remove-password")}>{t("Ta bort")}</button>}</div>
    </div>
    {!both && <p className="login-method-note">{t("Den sista inloggningsmetoden kan inte tas bort.")}</p>}
    {action === "password" && <form className="login-method-form" onSubmit={savePassword}>
      <h4>{methods.password ? t("Ändra lösenord") : t("Lägg till lösenord")}</h4>
      {methods.password && <><label htmlFor="login-current">{t("Nuvarande lösenord")}</label><input id="login-current" type={show ? "text" : "password"} autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required /></>}
      <label htmlFor="login-new">{t("Nytt lösenord")}</label>
      <div className="auth-password"><input id="login-new" type={show ? "text" : "password"} autoComplete="new-password" minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} required /><button className="auth-show-password" type="button" onClick={() => setShow(!show)} aria-label={show ? t("Dölj lösenord") : t("Visa lösenord")}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
      <div className="login-method-form-actions"><button className="primary" disabled={busy}>{t("Spara")}</button><button type="button" className="secondary" onClick={() => setAction(null)}>{t("Avbryt")}</button></div>
    </form>}
    {action === "connect-google" && <form className="login-method-form" onSubmit={connectGoogle}>
      <h4>{t("Koppla Google-konto")}</h4><label htmlFor="google-confirm">{t("Bekräfta med ditt lösenord")}</label>
      <input id="google-confirm" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
      <div className="login-method-form-actions"><button className="primary" disabled={busy}>{t("Fortsätt med Google")}</button><button type="button" className="secondary" onClick={() => setAction(null)}>{t("Avbryt")}</button></div>
    </form>}
    {(action === "remove-google" || action === "remove-password") && <form className="login-method-form" onSubmit={(event) => { event.preventDefault(); void remove(action === "remove-google" ? "google" : "password"); }}>
      <h4>{action === "remove-google" ? t("Ta bort Google-koppling") : t("Ta bort lösenord")}</h4>
      <label htmlFor="remove-current">{t("Bekräfta med ditt lösenord")}</label><input id="remove-current" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
      <div className="login-method-form-actions"><button className="primary" disabled={busy}>{t("Ta bort")}</button><button type="button" className="secondary" onClick={() => setAction(null)}>{t("Avbryt")}</button></div>
    </form>}
    {confirmGoogle && <div className="account-reauth-overlay"><section className="account-reauth-dialog" role="dialog" aria-modal="true" aria-labelledby="account-reauth-title">
      <KeyRound size={25} aria-hidden="true" /><h4 id="account-reauth-title">{t("Bekräfta din identitet")}</h4>
      <p>{t("För att skydda ditt konto behöver du bekräfta din identitet med Google innan du kan lägga till ett lösenord.")}</p>
      <div className="login-method-form-actions"><button type="button" className="primary" onClick={() => location.assign("/auth/reauth")}>{t("Bekräfta med Google")}</button><button type="button" className="secondary" onClick={() => setConfirmGoogle(false)}>{t("Avbryt")}</button></div>
    </section></div>}
    {message && <p role="status" className="login-method-feedback">{t(message)}</p>}
  </section>;
}
