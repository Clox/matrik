const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);

const copy = {
  sv: {
    verify: { subject: "Bekräfta din e-postadress för Matrik", heading: "Bekräfta din e-postadress", body: "Använd länken inom 30 minuter för att bekräfta din adress.", action: "Bekräfta e-postadress", ignore: "Om du inte begärde detta kan du ignorera meddelandet." },
    reset: { subject: "Återställ ditt Matrik-lösenord", heading: "Återställ ditt lösenord", body: "Använd länken inom 20 minuter för att välja ett nytt lösenord.", action: "Välj nytt lösenord", ignore: "Om du inte begärde detta kan du ignorera meddelandet." },
    code: { subject: "Din säkerhetskod för Matrik", heading: "Bekräfta din identitet", body: "Ange koden i Matrik inom 10 minuter. Koden kan bara användas en gång.", ignore: "Om du inte begärde detta kan du ignorera meddelandet." },
    security: { subject: "Säkerhetsändring i Matrik", heading: "Ändring på ditt Matrik-konto", body: "En säkerhetsrelaterad ändring har gjorts på ditt Matrik-konto.", ignore: "Om du inte gjorde ändringen, kontakta Matrik-administratören omedelbart." },
    test: { subject: "Matrik: test av e-post", heading: "E-post från Matrik", body: "Detta är ett test av transaktionell e-post. Svenska tecken: å, ä, ö. Mobil och dator ska visa samma innehåll.", ignore: "Ingen åtgärd behövs." },
  },
  es: {
    verify: { subject: "Confirma tu correo para Matrik", heading: "Confirma tu correo electrónico", body: "Usa el enlace durante los próximos 30 minutos para confirmar tu dirección.", action: "Confirmar correo", ignore: "Si no lo solicitaste, puedes ignorar este mensaje." },
    reset: { subject: "Restablece tu contraseña de Matrik", heading: "Restablece tu contraseña", body: "Usa el enlace durante los próximos 20 minutos para elegir una contraseña nueva.", action: "Elegir contraseña", ignore: "Si no lo solicitaste, puedes ignorar este mensaje." },
    code: { subject: "Tu código de seguridad de Matrik", heading: "Confirma tu identidad", body: "Introduce el código en Matrik durante los próximos 10 minutos. Solo se puede usar una vez.", ignore: "Si no lo solicitaste, puedes ignorar este mensaje." },
    security: { subject: "Cambio de seguridad en Matrik", heading: "Cambio en tu cuenta de Matrik", body: "Se ha realizado un cambio de seguridad en tu cuenta de Matrik.", ignore: "Si no hiciste el cambio, contacta de inmediato con la administración de Matrik." },
    test: { subject: "Matrik: prueba de correo", heading: "Correo de Matrik", body: "Esta es una prueba de correo transaccional. Caracteres en español: á, é, í, ó, ú, ü, ñ, ¿¡. El contenido debe verse bien en móvil y computadora.", ignore: "No tienes que hacer nada." },
  },
};

export function renderMail(kind, { language = "sv", subject, url, code } = {}) {
  const lang = language === "es" ? "es" : "sv";
  const item = copy[lang][kind];
  if (!item) throw new Error("Okänd e-postmall.");
  if (url && !/^https:\/\/[^\s]+$/.test(url)) throw new Error("E-postlänken måste vara HTTPS.");
  if (code && (kind !== "code" || !/^\d{6}$/.test(code))) throw new Error("Ogiltig e-postkod.");
  const title = subject || item.subject;
  if (!title) throw new Error("E-postämne saknas.");
  const actionText = url ? `\n\n${item.action}: ${url}` : "";
  const text = `${item.heading}\n\n${item.body}${code ? `\n\n${code}` : ""}${actionText}\n\n${item.ignore}\n\nMatrik`;
  const actionHtml = url ? `<p style="margin:24px 0"><a href="${escapeHtml(url)}" style="background:#204b38;color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:6px;display:inline-block">${escapeHtml(item.action)}</a></p><p style="word-break:break-all;font-size:13px;color:#425b4e">${escapeHtml(url)}</p>` : "";
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f6f5f0;color:#25382e;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f5f0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e6e9e2;border-radius:10px"><tr><td style="padding:28px 28px 24px"><div style="font-size:23px;font-weight:700;color:#204b38;letter-spacing:-.4px">Matrik</div><h1 style="font-size:22px;line-height:1.3;margin:24px 0 12px;color:#204b38">${escapeHtml(item.heading)}</h1><p style="font-size:16px;line-height:1.5;margin:0">${escapeHtml(item.body)}</p>${code ? `<p style="font-size:30px;font-weight:700;letter-spacing:.35em;color:#204b38">${code}</p>` : ""}${actionHtml}<p style="font-size:14px;line-height:1.5;color:#596b5f;margin:24px 0 0">${escapeHtml(item.ignore)}</p></td></tr></table></td></tr></table></body></html>`;
  return { subject: title, text, html };
}
