import { useEffect, useState } from "react";
import { Download, Share2, X } from "lucide-react";
import { installedMode, deferRecommendation } from "./install-state.js";
export { recordInstallVisit, canRecommendInstall } from "./install-state.js";

function previewInstallDevice() {
  if (!["localhost", "127.0.0.1"].includes(window.location.hostname)) return "";
  const device = window.matrikInstallPreviewDevice ||
    new URLSearchParams(window.location.search).get("installPreview");
  return ["iphone", "ipad"].includes(device) ? device : "";
}

export function useInstall() {
  const [prompt, setPrompt] = useState(null);
  const [installed, setInstalled] = useState(installedMode);
  const [help, setHelp] = useState(false);
  const [recommendation, setRecommendation] = useState(false);
  const [helpLanguage, setHelpLanguage] = useState(() => navigator.language?.startsWith("es") ? "es" : "sv");
  useEffect(() => {
    const before = (event) => { event.preventDefault(); setPrompt(event); };
    const after = () => { setInstalled(true); setPrompt(null); setHelp(false); setRecommendation(false); };
    window.addEventListener("beforeinstallprompt", before);
    window.addEventListener("appinstalled", after);
    return () => { window.removeEventListener("beforeinstallprompt", before); window.removeEventListener("appinstalled", after); };
  }, []);
  const install = async () => {
    setRecommendation(false);
    if (previewInstallDevice()) {
      setHelpLanguage(document.documentElement.lang === "es" ? "es" : "sv");
      setHelp(true);
      return;
    }
    if (prompt) {
      try {
        await prompt.prompt();
        const result = await prompt.userChoice;
        setPrompt(null);
        if (result?.outcome === "accepted") setRecommendation(false);
        else setHelp(false);
      } catch { setHelp(true); }
    } else setHelp(true);
  };
  const dismiss = (never = false) => {
    deferRecommendation(never);
    setRecommendation(false);
  };
  return { installed, help, setHelp, recommendation, setRecommendation, helpLanguage, setHelpLanguage, install, dismiss };
}

const copy = {
  sv: {
    title: "Installera Matrik", now: "Inte nu", never: "Fråga inte igen",
    benefit: "Ha din måltidsplanering nära till hands.",
    points: ["Öppna direkt från hemskärmen.", "Använd Matrik även offline.", "Få mer plats utan adressfältet."],
    guide: "Installera från matrik.se", iphone: "iPhone", ipad: "iPad",
    iosPhone: ["Öppna matrik.se i Safari.", "Tryck på Dela. Om knappen inte syns, öppna sidmenyn vid adressfältet och välj Dela.", "Bläddra till Lägg till på hemskärmen. Saknas valet, välj Redigera åtgärder och lägg till det.", "Slå på Öppna som webbapp om valet visas. Tryck på Lägg till."],
    iosPad: ["Öppna matrik.se i Safari.", "Tryck på Dela, sedan Visa mer och Lägg till på hemskärmen.", "Aktivera Öppna som webbapp om valet visas. Tryck på Lägg till."],
    other: "Öppna webbläsarens meny medan du är på matrik.se och välj Installera app eller Lägg till på hemskärmen. Om alternativet saknas kan du prova Safari på iPhone/iPad eller Chrome på Android och dator.",
    source: "Apples officiella guide", note: "Installera från den öppna sidan matrik.se, inte från supportsidan.",
  },
  es: {
    title: "Instalar Matrik", now: "Ahora no", never: "No volver a preguntar",
    benefit: "Ten tu planificación de comidas a la mano.",
    points: ["Ábrelo desde la pantalla de inicio.", "Usa Matrik sin conexión.", "Aprovecha más espacio sin la barra del navegador."],
    guide: "Instala desde matrik.se", iphone: "iPhone", ipad: "iPad",
    iosPhone: ["Abre matrik.se en Safari.", "Toca Compartir. Si no ves el botón, abre Menú de página junto a la barra de direcciones y elige Compartir.", "Busca Agregar a Inicio. Si no aparece, toca Editar acciones para añadirlo.", "Activa Abrir como app web si aparece y toca Agregar."],
    iosPad: ["Abre matrik.se en Safari.", "Toca Compartir. Si es necesario, toca Más y luego Agregar a Inicio.", "Activa Abrir como app web si aparece y toca Agregar."],
    other: "Desde matrik.se, abre el menú del navegador y elige Instalar app o Agregar a Inicio. Si no aparece, prueba Safari en iPhone/iPad o Chrome en Android y computadores.",
    source: "Guía oficial de Apple", note: "Instala desde la página abierta matrik.se, no desde la página de ayuda.",
  },
};

export function InstallControl({ install, language, subtle = false }) {
  return <button type="button" className={subtle ? "install-link" : "secondary"} onClick={install}><Download size={17} aria-hidden="true" /> {copy[language].title}</button>;
}

export function InstallDialogs({ state, language }) {
  const c = copy[language];
  const previewDevice = previewInstallDevice();
  const touchMac = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  const ios = Boolean(previewDevice) || /iPad|iPhone|iPod/.test(navigator.userAgent) || touchMac;
  const ipad = previewDevice === "ipad" || (!previewDevice && (/iPad/.test(navigator.userAgent) || touchMac));
  const guide = copy[state.helpLanguage];
  return <>
    {state.recommendation && !state.installed && <div className="install-overlay" role="presentation"><section className="install-dialog" role="dialog" aria-modal="true" aria-label={c.title}>
      <img src="/brand-mark.svg" alt="" className="install-mark" /><h2>{c.title}</h2><p>{c.benefit}</p><ul>{c.points.map((point) => <li key={point}>{point}</li>)}</ul>
      <div className="install-actions"><InstallControl install={state.install} language={language} /><button type="button" className="secondary" onClick={() => state.dismiss(false)}>{c.now}</button><button type="button" className="install-link" onClick={() => state.dismiss(true)}>{c.never}</button></div>
    </section></div>}
    {state.help && !state.installed && <div className="install-overlay" role="presentation"><section className="install-dialog" role="dialog" aria-modal="true" aria-label={guide.guide}>
      <button type="button" className="install-close" onClick={() => state.setHelp(false)} aria-label={state.helpLanguage === "es" ? "Cerrar" : "Stäng"}><X size={20} /></button><h2>{guide.guide}</h2>
      <div className="install-help-languages"><button type="button" aria-pressed={state.helpLanguage === "sv"} onClick={() => state.setHelpLanguage("sv")}>Svenska</button><button type="button" aria-pressed={state.helpLanguage === "es"} onClick={() => state.setHelpLanguage("es")}>Español</button></div>
      {ios ? <><p><Share2 size={17} aria-hidden="true" /> {ipad ? guide.ipad : guide.iphone}</p><ol>{(ipad ? guide.iosPad : guide.iosPhone).map((step) => <li key={step}>{step}</li>)}</ol><p className="install-source">{guide.note} <a href={state.helpLanguage === "sv" ? `https://support.apple.com/sv-se/guide/${ipad ? "ipad/ipad8f1f7a29/27/ipados/27" : "iphone/iphea86e5236/ios"}` : `https://support.apple.com/es-us/guide/${ipad ? "ipad/ipad8f1f7a29/ipados" : "iphone/iphea86e5236/ios"}`} target="_blank" rel="noreferrer">{guide.source}</a></p></> : <p>{guide.other}</p>}
    </section></div>}
  </>;
}
