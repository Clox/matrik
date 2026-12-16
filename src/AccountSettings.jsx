import { t } from "./language.jsx";
import React, { useState } from "react";
import LoginMethods from "./LoginMethods.jsx";
import InlineNameEditor from "./InlineNameEditor.jsx";

export default function AccountSettings({ status, showHeading = true }) {
  const [name, setName] = useState(status.displayName || "");
  async function saveName(displayName) {
    const response = await fetch("/api/account", {
      method: "PATCH", headers: { "Content-Type": "application/json", "x-matrik-csrf": status.csrf },
      body: JSON.stringify({ displayName }),
    });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(value.error || `Fel ${response.status}`);
    setName(value.displayName);
    window.dispatchEvent(new CustomEvent("matrik:account-name-changed", { detail: { accountId: status.accountId, displayName: value.displayName } }));
  }
  return <section className="account-settings">
    {showHeading && <h2>{t("Mitt konto")}</h2>}
    <InlineNameEditor value={name} label={t("Visningsnamn")} onSave={saveName} />
    <LoginMethods status={status} />
    <p><a href={document.documentElement.lang === "es" ? "/es/privacidad/index.html" : "/integritet/index.html"}>{t("Integritetspolicy")}</a></p>
  </section>;
}
