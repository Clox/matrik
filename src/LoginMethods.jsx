import { t } from "./language.jsx";
import React, { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, KeyRound, Mail } from "lucide-react";

export default function LoginMethods({ status }) {
  const [methods, setMethods] = useState(null);
  const [action, setAction] = useState(null);
  const [password, setPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [show, setShow] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState(null);
  const [code, setCode] = useState("");
  const [retryAt, setRetryAt] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const pending = useRef(null);
  async function load() {
    const response = await fetch("/api/account/login-methods", { cache: "no-store" });
    if (response.ok) setMethods(await response.json());
  }
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    if (!challenge) return;
    const timer = setInterval(() => setRemaining(Math.max(0, Math.ceil((retryAt - Date.now()) / 1000))), 1000);
    return () => clearInterval(timer);
  }, [challenge, retryAt]);
  async function request(url, method, body) {
    const response = await fetch(url, { method, headers: { "Content-Type": "application/json", "x-matrik-csrf": status.csrf }, body: JSON.stringify(body) });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) { const error = new Error(value.error || `Fel ${response.status}`); error.code = value.code; throw error; }
    return value;
  }
  function chooseAction(next) {
    setMessage(""); setCurrentPassword(""); setPassword("");
    setAction(next);
  }
  async function confirm(actionName, continuation) {
    setBusy(true); setMessage("");
    try {
      const result = await request("/api/account/challenge", "POST", { action: actionName });
      pending.current = { actionName, continuation };
      setChallenge(result.email); setCode("");
      setRetryAt(Date.now() + result.retryAfterSeconds * 1000);
      setRemaining(result.retryAfterSeconds);
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  async function verify(event) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      await request("/api/account/challenge/verify", "POST", { action: pending.current.actionName, code });
      const continuation = pending.current.continuation;
      pending.current = null; setChallenge(null); setCode("");
      await continuation();
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  async function resend() {
    if (!pending.current || Date.now() < retryAt) return;
    setBusy(true); setMessage("");
    try {
      const result = await request("/api/account/challenge", "POST", { action: pending.current.actionName });
      setChallenge(result.email); setCode(""); setRetryAt(Date.now() + result.retryAfterSeconds * 1000); setRemaining(result.retryAfterSeconds);
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  async function cancelChallenge() {
    if (!pending.current) return;
    setBusy(true); setMessage("");
    try {
      await request("/api/account/challenge/cancel", "POST", { action: pending.current.actionName });
      pending.current = null; setChallenge(null); setCode(""); setAction(null);
    } catch (error) { setMessage(error.message); } finally { setBusy(false); }
  }
  async function cancelPassword() {
    setBusy(true); setMessage("");
    try {
      await request("/api/account/challenge/cancel", "POST", { action: "password" });
      setPassword(""); setAction(null);
    } catch (error) { setMessage(error.message); } finally { setBusy(false); }
  }
  async function savePassword(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await request("/api/account/password", "POST", { password });
      setPassword(""); setCurrentPassword(""); setAction(null);
      setMessage("Lösenordet är sparat."); await load();
    } catch (error) { setMessage(error.message); } finally { setBusy(false); }
  }
  async function startPassword() {
    chooseAction("password");
    await confirm("password", async () => setAction("password-form"));
  }
  async function remove(method) {
    await confirm(`remove-${method}`, async () => {
    setBusy(true);
    try {
      await request(`/api/account/login-methods/${method}`, "DELETE", {});
      setCurrentPassword(""); setAction(null);
      setMessage("Inloggningsmetoden är borttagen."); await load();
    } catch (error) { setMessage(error.message); } finally { setBusy(false); }
    });
  }
  async function connectGoogle(event) {
    event.preventDefault();
    await confirm("link-google", () => location.assign("/auth/login?link=1"));
  }
  if (!methods) return null;
  const both = methods.google && methods.password;
  return <section className="login-methods">
    <h3>{t("Inloggningsmetoder")}</h3>
    <div className="login-method-row">
      <img src="/google-g.png" alt="" width="24" height="24" />
      <div className="login-method-info"><strong>Google</strong><small>{methods.google ? t("Kopplad") : t("Inte kopplad")}{methods.google && methods.googleEmail ? ` · ${methods.googleEmail}` : ""}</small></div>
      <div className="login-method-buttons">{methods.google ? both && <button className="secondary" type="button" onClick={() => chooseAction("remove-google")}>{t("Ta bort")}</button>
        : <button className="secondary" type="button" onClick={() => chooseAction("connect-google")}>{t("Koppla")}</button>}</div>
    </div>
    <div className="login-method-row">
      <Mail size={24} aria-hidden="true" />
      <div className="login-method-info"><strong>{t("E-post och lösenord")}</strong><small>{methods.password ? t("Aktiverad") : t("Inte aktiverad")}{methods.password && methods.email ? ` · ${methods.email}` : ""}</small></div>
      <div className="login-method-buttons"><button className="secondary" type="button" onClick={startPassword} disabled={busy}>{methods.password ? t("Ändra") : t("Lägg till")}</button>
        {both && <button className="secondary" type="button" onClick={() => chooseAction("remove-password")}>{t("Ta bort")}</button>}</div>
    </div>
    {!both && <p className="login-method-note">{t("Den sista inloggningsmetoden kan inte tas bort.")}</p>}
    {action === "password-form" && <form className="login-method-form" onSubmit={savePassword}>
      <h4>{methods.password ? t("Ändra lösenord") : t("Lägg till lösenord")}</h4>
      <label htmlFor="login-new">{t("Nytt lösenord")}</label>
      <div className="auth-password"><input id="login-new" type={show ? "text" : "password"} autoComplete="new-password" minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} required /><button className="auth-show-password" type="button" onClick={() => setShow(!show)} aria-label={show ? t("Dölj lösenord") : t("Visa lösenord")}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
      <div className="login-method-form-actions"><button className="primary" disabled={busy}>{t("Spara")}</button><button type="button" className="secondary" onClick={cancelPassword} disabled={busy}>{t("Avbryt")}</button></div>
    </form>}
    {action === "connect-google" && <form className="login-method-form" onSubmit={connectGoogle}>
      <h4>{t("Koppla Google-konto")}</h4><p>{t("Bekräfta först din identitet med en kod till din verifierade e-postadress.")}</p>
      <div className="login-method-form-actions"><button className="primary" disabled={busy}>{t("Fortsätt med Google")}</button><button type="button" className="secondary" onClick={() => setAction(null)}>{t("Avbryt")}</button></div>
    </form>}
    {(action === "remove-google" || action === "remove-password") && <form className="login-method-form" onSubmit={(event) => { event.preventDefault(); void remove(action === "remove-google" ? "google" : "password"); }}>
      <h4>{action === "remove-google" ? t("Ta bort Google-koppling") : t("Ta bort lösenord")}</h4>
      <p>{t("Bekräfta först din identitet med en kod till din verifierade e-postadress.")}</p>
      <div className="login-method-form-actions"><button className="primary" disabled={busy}>{t("Ta bort")}</button><button type="button" className="secondary" onClick={() => setAction(null)}>{t("Avbryt")}</button></div>
    </form>}
    {challenge && <div className="account-reauth-overlay"><section className="account-reauth-dialog" role="dialog" aria-modal="true" aria-labelledby="account-reauth-title">
      <KeyRound size={25} aria-hidden="true" /><h4 id="account-reauth-title">{t("Bekräfta din identitet")}</h4>
      <p>{t("För att skydda ditt konto har vi skickat en sexsiffrig kod till")} <strong>{challenge}</strong>.</p>
      <form className="account-reauth-form" onSubmit={verify}><label htmlFor="account-code">{t("Engångskod")}</label><input id="account-code" autoFocus type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required />
        <div className="account-reauth-actions"><button type="submit" className="primary" disabled={busy || code.length !== 6}>{t("Bekräfta")}</button><button type="button" className="secondary" onClick={cancelChallenge} disabled={busy}>{t("Avbryt")}</button></div>
        <button type="button" className="account-reauth-resend" onClick={resend} disabled={busy || remaining > 0}>{remaining > 0 ? `${t("Skicka ny kod")} (${remaining} s)` : t("Skicka ny kod")}</button></form>
      {message && <p role="alert" className="login-method-feedback">{t(message)}</p>}
    </section></div>}
    {!challenge && message && <p role="status" className="login-method-feedback">{t(message)}</p>}
  </section>;
}
