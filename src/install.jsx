import { useEffect, useRef, useState } from "react";
import { Download, Share2, X } from "lucide-react";
import { installedMode, deferRecommendation } from "./install-state.js";
import { confirmedRelatedInstallation, installPlatform, requestBrowserInstallation } from "./install-browser.js";
export { recordInstallVisit, canRecommendInstall } from "./install-state.js";

export function useInstall() {
  const [installed, setInstalled] = useState(() => installedMode() || window.matrikInstallationConfirmed === true);
  const [installNotice, setInstallNotice] = useState(false);
  const [help, setHelp] = useState(false);
  const [recommendation, setRecommendation] = useState(false);
  const busy = useRef(false);
  useEffect(() => {
    let active = true;
    const after = () => {
      const standalone = installedMode();
      setInstalled(true);
      if (!standalone) setInstallNotice(true);
      setHelp(false);
      setRecommendation(false);
    };
    const mode = window.matchMedia("(display-mode: standalone)");
    const changed = () => { if (installedMode()) after(); };
    window.addEventListener("appinstalled", after);
    mode.addEventListener?.("change", changed);
    const manifestUrl = document.querySelector('link[rel="manifest"]')?.href || "/manifest.webmanifest";
    const check = () => { void confirmedRelatedInstallation(navigator, location.origin, manifestUrl).then((confirmed) => { if (active && confirmed) after(); }); };
    const visible = () => { if (!document.hidden) { changed(); check(); } };
    check();
    document.addEventListener("visibilitychange", visible);
    return () => { active = false; window.removeEventListener("appinstalled", after); mode.removeEventListener?.("change", changed); document.removeEventListener("visibilitychange", visible); };
  }, []);
  const install = async () => {
    if (busy.current || installed) return;
    busy.current = true;
    setRecommendation(false);
    try { setHelp(await requestBrowserInstallation(window) === "help"); }
    finally { busy.current = false; }
  };
  const dismiss = (never = false) => {
    deferRecommendation(never);
    setRecommendation(false);
  };
  return { installed, installNotice, help, setHelp, recommendation, setRecommendation, install, dismiss };
}

const installAppName = import.meta.env?.DEV ? "Matrik DEV" : "Matrik";
const installAddress = import.meta.env?.DEV && typeof window !== "undefined"
  ? window.location.origin
  : "matrik.se";
const copy = {
  sv: {
    title: `Installera ${installAppName}`, now: "Inte nu", never: "Fråga inte igen",
    installed: `Chrome stängde installationsrutan. Öppna ${installAppName} från applistan eller startskärmen; den öppnas inte automatiskt. Om du inte hittar den, uppdatera Chrome och försök installera igen.`,
    benefit: "Ha din måltidsplanering nära till hands.",
    points: ["Öppna direkt från hemskärmen.", "Använd Matrik även offline.", "Få mer plats utan adressfältet."],
    guide: `Installera från ${installAddress}`, iphone: "iPhone", ipad: "iPad",
    iosPhone: [`Öppna ${installAddress} i Safari.`, "Tryck på Dela. Om knappen inte syns, öppna sidmenyn vid adressfältet och välj Dela.", "Bläddra till Lägg till på hemskärmen. Saknas valet, välj Redigera åtgärder och lägg till det.", "Slå på Öppna som webbapp om valet visas. Tryck på Lägg till."],
    iosPad: [`Öppna ${installAddress} i Safari.`, "Tryck på Dela vid adressfältet. Beroende på layout kan knappen finnas under Mer eller sidmenyn. Välj Lägg till på hemskärmen, eventuellt under Visa mer. Saknas valet, kontrollera Redigera åtgärder.", "Aktivera Öppna som webbapp om valet visas. Tryck på Lägg till."],
    android: "Öppna webbläsarens meny (⋮) och välj Installera och skapa genväg eller Lägg till på startskärmen, sedan Installera. Menynamnen varierar mellan versioner och webbläsare. Om valet saknas kan du fortsätta använda Matrik här.",
    mac: "I Safari: välj Arkiv → Lägg till i Dock om valet finns (macOS Sonoma eller senare). Bekräfta med Lägg till. I andra webbläsare finns installation i menyn eller vid adressfältet.",
    desktop: `Öppna webbläsarens meny på ${installAddress} och välj Installera app om alternativet finns. Installationsalternativet kan också finnas vid adressfältet.`,
    source: "Apples officiella guide", note: `Installera från den öppna sidan ${installAddress}, inte från supportsidan.`,
  },
  es: {
    title: `Instalar ${installAppName}`, now: "Ahora no", never: "No volver a preguntar",
    installed: `Chrome cerró el cuadro de instalación. Abre ${installAppName} desde la pantalla de inicio o la lista de aplicaciones; no se abrirá automáticamente. Si no la encuentras, actualiza Chrome e inténtalo de nuevo.`,
    benefit: "Ten tu planificación de comidas a mano.",
    points: ["Ábrelo desde la pantalla de inicio.", "Usa Matrik sin conexión.", "Aprovecha más espacio sin la barra del navegador."],
    guide: `Instala desde ${installAddress}`, iphone: "iPhone", ipad: "iPad",
    iosPhone: [`Abre ${installAddress} en Safari.`, "Toca Compartir. Si no ves el botón, abre Menú de página junto a la barra de direcciones y elige Compartir.", "Busca Agregar a Inicio. Si no aparece, toca Editar acciones para añadirlo.", "Activa Abrir como app web si aparece y toca Agregar."],
    iosPad: [`Abre ${installAddress} en Safari.`, "Toca Compartir junto a la barra de direcciones; según el diseño, puede estar en Más o en el menú de página. Elige Agregar a Inicio, si es necesario desde Más. Si no aparece, revisa Editar acciones.", "Activa Abrir como app web si aparece y toca Agregar."],
    android: "Abre el menú del navegador (⋮) y elige Instalar y crear acceso directo o Agregar a la pantalla de inicio y después Instalar. Los nombres varían según la versión y el navegador. Si no aparece la opción, puedes seguir usando Matrik aquí.",
    mac: "En Safari: elige Archivo → Agregar al Dock si está disponible (macOS Sonoma o posterior) y confirma. En otros navegadores, busca la instalación en el menú o junto a la barra de direcciones.",
    desktop: `En ${installAddress}, abre el menú del navegador y elige Instalar aplicación si está disponible. La opción también puede aparecer junto a la barra de direcciones.`,
    source: "Guía oficial de Apple", note: `Instala desde la página abierta ${installAddress}, no desde la página de ayuda.`,
  },
};

export function InstallControl({ install, language, subtle = false }) {
  return <button type="button" className={subtle ? "install-link" : "secondary"} onClick={install}><Download size={17} aria-hidden="true" /> {copy[language].title}</button>;
}

export function InstallDialogs({ state, language }) {
  const dialog = useRef(null);
  useEffect(() => {
    if ((!state.help && !state.recommendation) || state.installed) return;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.current?.querySelector("button")?.focus();
    const keyboard = (event) => {
      if (event.key === "Escape") {
        if (state.help) state.setHelp(false); else state.dismiss(false);
      }
      if (event.key !== "Tab") return;
      const buttons = [...dialog.current.querySelectorAll("button, a[href]")];
      const first = buttons[0], last = buttons.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", keyboard);
    return () => { document.body.style.overflow = overflow; document.removeEventListener("keydown", keyboard); previous?.focus(); };
  }, [state.help, state.recommendation, state.installed]);
  const c = copy[language];
  const platform = installPlatform(navigator);
  const ios = platform === "iphone" || platform === "ipad";
  const ipad = platform === "ipad";
  const guide = c;
  return <>
    {state.installNotice && <p className="notice" role="status">{c.installed}</p>}
    {state.recommendation && !state.installed && <div className="install-overlay" role="presentation"><section ref={dialog} className="install-dialog" role="dialog" aria-modal="true" aria-label={c.title}>
      <img src="/brand-mark.svg?v=3" alt="" className="install-mark" /><h2>{c.title}</h2><p>{c.benefit}</p><ul>{c.points.map((point) => <li key={point}>{point}</li>)}</ul>
      <div className="install-actions"><InstallControl install={state.install} language={language} /><button type="button" className="secondary" onClick={() => state.dismiss(false)}>{c.now}</button><button type="button" className="install-link" onClick={() => state.dismiss(true)}>{c.never}</button></div>
    </section></div>}
    {state.help && !state.installed && <div className="install-overlay" role="presentation"><section ref={dialog} className="install-dialog" role="dialog" aria-modal="true" aria-label={guide.guide}>
      <button type="button" className="install-close" onClick={() => state.setHelp(false)} aria-label={language === "es" ? "Cerrar" : "Stäng"}><X size={20} /></button><h2>{guide.guide}</h2>
      {ios ? <><p><Share2 size={17} aria-hidden="true" /> {ipad ? guide.ipad : guide.iphone}</p><ol>{(ipad ? guide.iosPad : guide.iosPhone).map((step) => <li key={step}>{step}</li>)}</ol><p className="install-source">{guide.note} <a href={language === "sv" ? `https://support.apple.com/sv-se/guide/${ipad ? "ipad/ipad8f1f7a29/ipados" : "iphone/iphea86e5236/ios"}` : `https://support.apple.com/es-us/guide/${ipad ? "ipad/ipad8f1f7a29/ipados" : "iphone/iphea86e5236/ios"}`} target="_blank" rel="noreferrer">{guide.source}</a></p></> : <p>{guide[platform]}</p>}
    </section></div>}
  </>;
}
