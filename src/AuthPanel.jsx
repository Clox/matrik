import { ChevronDown, Eye, EyeOff, Mail } from "lucide-react";
import React, { useEffect, useState } from "react";
import { t } from "./language.jsx";
import { emailLoginShouldStartExpanded, rememberSuccessfulLoginMethod } from "./login-preferences.js";

const joinPath = /^\/join\/[A-HJ-NP-Z2-9]{6}$/;
const initialHash = new URLSearchParams(window.location.hash.slice(1));
const initialQuery = new URLSearchParams(window.location.search);

export default function AuthPanel({ status, startLogin }) {
  const [view, setView] = useState(initialHash.has("verify") ? "verify" : initialHash.has("reset") ? "reset" : initialQuery.get("login_error") === "link_required" ? "link" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [emailExpanded, setEmailExpanded] = useState(emailLoginShouldStartExpanded);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [devAccount, setDevAccount] = useState("");
  const [token] = useState(initialHash.get("verify") || initialHash.get("reset") || "");
  const returnTo = joinPath.test(window.location.pathname) ? window.location.pathname : "/";
  useEffect(() => { if (token) history.replaceState(null, "", window.location.pathname); }, [token]);

  async function send(url, body) {
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
      credentials: "same-origin", body: JSON.stringify(body) });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(value.error || `Fel ${response.status}`);
    return value;
  }

  async function submit(event) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      if (view === "login") {
        const result = await send("/auth/email/login", { email, password, returnTo });
        rememberSuccessfulLoginMethod("email");
        window.location.replace(result.returnTo || "/"); return;
      }
      if (view === "link") {
        const result = await send("/auth/link-google", { password });
        window.location.replace(result.returnTo || "/"); return;
      }
      if (view === "register") {
        const result = await send("/auth/email/register", { email, password, returnTo, language: document.documentElement.lang });
        setMessage(t(result.message)); setPassword(""); return;
      }
      if (view === "forgot") {
        const result = await send("/auth/email/forgot", { email, returnTo });
        setMessage(t(result.message)); return;
      }
      if (view === "verify") {
        await send("/auth/email/verify", { token });
        window.location.replace(returnTo); return;
      }
      if (view === "reset") {
        await send("/auth/email/reset", { token, password });
        setPassword(""); setView("login"); setMessage(t("Lösenordet är ändrat. Logga in igen.")); return;
      }
    } catch (failure) { setError(t(failure.message)); }
    finally { setBusy(false); }
  }

  async function loginAsDevAccount(account) {
    setDevAccount(account);
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await send("/auth/dev/login", { account, returnTo });
      window.location.replace(result.returnTo || "/");
    } catch (failure) {
      setDevAccount(""); setError(t(failure.message));
    } finally { setBusy(false); }
  }

  function changeView(next) { setView(next); setError(""); setMessage(""); setPassword(""); }
  const needsEmail = ["login", "register", "forgot"].includes(view);
  const needsPassword = ["login", "register", "link", "reset"].includes(view);
  const labels = { login: t("Logga in"), register: t("Skapa konto"), forgot: t("Återställ lösenord"), verify: t("Bekräfta e-postadress"), reset: t("Spara nytt lösenord"), link: t("Koppla Google till ditt konto") };
  const googleOption = <a className="google-login" href={`/auth/login?return=${encodeURIComponent(returnTo)}`} onClick={() => startLogin("google")}><img src="/google-g.png" alt="" />{t("Fortsätt med Google")}</a>;
  const divider = <div className="auth-divider"><span>{t("eller")}</span></div>;

  if (view === "login") return <section className="auth-panel" aria-label={t("Inloggningsalternativ")}>
    {status.configured && <>{googleOption}{divider}</>}
    <button className="auth-email-toggle" type="button" aria-expanded={emailExpanded}
      aria-controls="auth-email-login-panel" disabled={busy}
      onClick={() => setEmailExpanded((expanded) => !expanded)}>
      <span className="auth-email-toggle-label"><Mail size={18} aria-hidden="true" />{t("Logga in med e-post")}</span>
      <ChevronDown className={`auth-email-toggle-chevron${emailExpanded ? " is-open" : ""}`} size={18} aria-hidden="true" />
    </button>
    <div id="auth-email-login-panel" className={`auth-email-panel${emailExpanded ? " is-open" : ""}`}
      aria-hidden={!emailExpanded} inert={!emailExpanded}>
      <div className="auth-email-panel-inner">
        <form className="auth-email-login-form" onSubmit={submit} autoComplete="on">
          <label htmlFor="auth-email">{t("E-postadress")}</label>
          <input id="auth-email" type="email" name="email" autoComplete="username" inputMode="email"
            value={email} onChange={(e) => setEmail(e.target.value)} required />
          <label htmlFor="auth-password">{t("Lösenord")}</label>
          <div className="auth-password">
            <input id="auth-password" type={showPassword ? "text" : "password"} name="password"
              autoComplete="current-password" value={password}
              onChange={(e) => setPassword(e.target.value)} required />
            <button type="button" className="auth-show-password" onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? t("Dölj lösenord") : t("Visa lösenord")}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button>
          </div>
          <button className="primary" disabled={busy}>{labels.login}</button>
        </form>
        <button type="button" className="auth-forgot-link" onClick={() => changeView("forgot")}>{t("Glömt lösenordet?")}</button>
        {message && <p role="status">{message}</p>}
        {error && <p className="notice" role="alert">{error}</p>}
      </div>
    </div>
    <p className="auth-register-link"><span>{t("Inget konto?")}</span>{" "}<button type="button" onClick={() => changeView("register")}>{t("Registrera dig")}</button></p>
    {status.devLoginAvailable && import.meta.env.DEV && <details className="dev-login-tools">
      <summary>{t("Logga in direkt som testkonto")}</summary>
      <div className="dev-login-picker">
        <label htmlFor="dev-login-account">{t("Välj användare…")}</label>
        <select id="dev-login-account" value={devAccount} disabled={busy}
          onChange={(event) => { if (event.target.value) loginAsDevAccount(event.target.value); }}>
          <option value="">{t("Välj användare…")}</option>
          <option value="admin">{t("Testadministratör")}</option>
          <option value="member">{t("Testmedlem")}</option>
        </select>
      </div>
    </details>}
  </section>;

  return <section className="auth-panel">
    {view !== "verify" && status.configured && <>{googleOption}{divider}</>}
    {view === "link" && <p>{t("Google-adressen tillhör redan ett Matrik-konto. Bekräfta kontots lösenord för att koppla Google.")}</p>}
    {view === "register" && !status.emailRegistrationReady && <p className="notice">{t("Registrering med e-post öppnar när e-postverifieringen är klar. Be administratören om ett testkonto under tiden.")}</p>}
    <form onSubmit={submit} autoComplete="on">
      {needsEmail && <><label htmlFor="auth-email">{t("E-postadress")}</label><input id="auth-email" type="email" name="email" autoComplete={view === "login" ? "username" : "email"} inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></>}
      {needsPassword && <><label htmlFor="auth-password">{view === "reset" ? t("Nytt lösenord") : t("Lösenord")}</label><div className="auth-password"><input id="auth-password" type={showPassword ? "text" : "password"} name={view === "register" || view === "reset" ? "new-password" : "password"} autoComplete={view === "register" || view === "reset" ? "new-password" : "current-password"} minLength={view === "register" || view === "reset" ? 12 : undefined} value={password} onChange={(e) => setPassword(e.target.value)} required /><button type="button" className="auth-show-password" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? t("Dölj lösenord") : t("Visa lösenord")}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></>}
      <button className="primary" disabled={busy || (view === "register" && !status.emailRegistrationReady)}>{labels[view]}</button>
    </form>
    {message && <p role="status">{message}</p>}
    {error && <p className="notice" role="alert">{error}</p>}
    <div className="auth-links">
      <button type="button" onClick={() => changeView("login")}>{t("Logga in")}</button>
    </div>
  </section>;
}
