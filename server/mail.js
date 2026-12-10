import nodemailer from "nodemailer";

export function mailConfigured() {
  const provider = process.env.MATRIK_MAIL_PROVIDER || "";
  const sender = process.env.MATRIK_MAIL_FROM_ADDRESS;
  if (!sender || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender)) return false;
  if (provider === "brevo") return Boolean(process.env.MATRIK_BREVO_API_KEY);
  if (provider === "mailpit") return process.env.MATRIK_ENVIRONMENT === "development" && process.env.MATRIK_SMTP_HOST === "127.0.0.1";
  if (provider === "smtp") return Boolean(process.env.MATRIK_SMTP_HOST && process.env.MATRIK_SMTP_USER && process.env.MATRIK_SMTP_PASSWORD);
  return false;
}

export class MailDeliveryError extends Error {
  constructor(code, retryable = false, retryAfterSeconds = null) {
    super(code === "limit" ? "E-postgränsen är nådd. Försök igen senare." :
      retryable ? "E-posttjänsten är tillfälligt otillgänglig. Försök igen senare." :
        "E-postmeddelandet kunde inte skickas.");
    this.name = "MailDeliveryError";
    this.code = code;
    this.retryable = retryable;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function retryAfter(response) {
  const value = response.headers.get("retry-after");
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, Math.ceil(seconds));
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, Math.ceil((date - Date.now()) / 1000)) : null;
}

async function sendBrevo(message) {
  let response;
  try {
    response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": process.env.MATRIK_BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { name: process.env.MATRIK_MAIL_FROM_NAME || "Matrik", email: process.env.MATRIK_MAIL_FROM_ADDRESS },
        to: [{ email: message.to, contactPixelTrackingConsent: false, removeTrackingPixel: true }],
        subject: message.subject, htmlContent: message.html, textContent: message.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new MailDeliveryError("network", true);
  }
  if (response.status === 201) {
    const body = await response.json().catch(() => ({}));
    return { accepted: true, providerMessageId: body.messageId || null };
  }
  // Never include response bodies: providers can echo credentials or message contents.
  if (response.status === 429) throw new MailDeliveryError("limit", true, retryAfter(response));
  if (response.status >= 500) throw new MailDeliveryError("provider", true, retryAfter(response));
  if (response.status === 401 || response.status === 403) throw new MailDeliveryError("authentication");
  throw new MailDeliveryError("rejected");
}

async function sendSmtp(message) {
  const port = Number(process.env.MATRIK_SMTP_PORT || 587);
  const local = process.env.MATRIK_MAIL_PROVIDER === "mailpit";
  const transporter = nodemailer.createTransport({
    host: process.env.MATRIK_SMTP_HOST, port, secure: port === 465,
    ...(local ? {} : { auth: { user: process.env.MATRIK_SMTP_USER, pass: process.env.MATRIK_SMTP_PASSWORD } }),
    requireTLS: !local && port !== 465, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
  });
  try {
    const result = await transporter.sendMail({ from: { name: process.env.MATRIK_MAIL_FROM_NAME || "Matrik", address: process.env.MATRIK_MAIL_FROM_ADDRESS }, to: message.to, subject: message.subject, html: message.html, text: message.text });
    return { accepted: result.accepted?.includes(message.to) || false, providerMessageId: result.messageId || null };
  } catch {
    throw new MailDeliveryError("provider", true);
  } finally { transporter.close(); }
}

export async function sendTransactional(message) {
  if (!mailConfigured()) throw new MailDeliveryError("configuration");
  if (!message?.to || !message?.subject || !message?.html || !message?.text) throw new MailDeliveryError("invalid");
  return process.env.MATRIK_MAIL_PROVIDER === "brevo" ? sendBrevo(message) : sendSmtp(message);
}
