import test from "node:test";
import assert from "node:assert/strict";
import { renderMail } from "../server/mail-template.js";
import { sendTransactional, MailDeliveryError } from "../server/mail.js";

test("mail template keeps Swedish and Spanish text readable without external images", () => {
  for (const language of ["sv", "es"]) {
    const message = renderMail("test", { language });
    assert.match(message.html, new RegExp(`<html lang="${language}">`));
    assert.match(message.html, /<meta charset="utf-8">/);
    assert.doesNotMatch(message.html, /<img|url\(/i);
    assert.match(message.text, language === "sv" ? /å, ä, ö/ : /ñ, ¿¡/);
  }
  const action = renderMail("verify", { url: "https://matrik.se/#verify=a&b" });
  assert.match(action.html, /#verify=a&amp;b/);
  assert.match(action.text, /#verify=a&b/);
  for (const language of ["sv", "es"]) {
    const code = renderMail("code", { language, code: "024681" });
    assert.match(code.html, /024681/);
    assert.match(code.text, /024681/);
    assert.match(code.html, new RegExp(`<html lang="${language}">`));
    assert.doesNotMatch(code.html, /<img|url\(/i);
  }
});

test("Brevo adapter sends both bodies, avoids tracking pixel, and classifies quota errors", async () => {
  const original = { ...process.env };
  const fetchOriginal = globalThis.fetch;
  process.env.MATRIK_MAIL_PROVIDER = "brevo";
  process.env.MATRIK_BREVO_API_KEY = "test-secret";
  process.env.MATRIK_MAIL_FROM_NAME = "Matrik";
  process.env.MATRIK_MAIL_FROM_ADDRESS = "noreply@matrik.se";
  const message = { to: "someone@example.invalid", ...renderMail("test") };
  try {
    globalThis.fetch = async (_url, options) => {
      const body = JSON.parse(options.body);
      assert.equal(body.sender.email, "noreply@matrik.se");
      assert.equal(body.to[0].contactPixelTrackingConsent, false);
      assert.equal(body.to[0].removeTrackingPixel, true);
      assert.ok(body.htmlContent && body.textContent);
      assert.equal(options.headers["api-key"], "test-secret");
      return new Response(JSON.stringify({ messageId: "accepted" }), { status: 201 });
    };
    assert.equal((await sendTransactional(message)).accepted, true);
    globalThis.fetch = async () => new Response("secret echoed by provider", { status: 429, headers: { "retry-after": "60" } });
    await assert.rejects(sendTransactional(message), (error) => {
      assert.ok(error instanceof MailDeliveryError);
      assert.equal(error.code, "limit");
      assert.equal(error.retryAfterSeconds, 60);
      assert.doesNotMatch(error.message, /secret/);
      return true;
    });
  } finally {
    globalThis.fetch = fetchOriginal;
    process.env = original;
  }
});
