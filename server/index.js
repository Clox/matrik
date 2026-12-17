import { publicCatalog, publicRecipe, householdRecipes } from "../shared/catalog-privacy.js";
import { validateInstructionSets, validateAnnotations } from "../shared/instruction-quantities.js";
import { readQuantityConfig, saveQuantityConfig, listQuantityVersions } from "./quantity-config.js";
import { setQuantityConfig } from "../shared/quantity-engine.js";
import { checkRecipe } from "../shared/recipe-quality.js";
import { validRecipePreferencesPatch } from "../shared/recipe-preferences.js";
import { devGoogleAllowed } from "./dev-google-login.js";
import "dotenv/config";
import express from "express";
import multer from "multer";
import crypto from "node:crypto";
import path from "node:path";
import fs from "node:fs";
import { spawn } from "node:child_process";
import sharp from "sharp";
import languages from "../shared/languages.json" with { type: "json" };
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { FRONT_STYLES, renderCard, validateCard } from "../shared/cards.js";
import {
  DEFAULT_PRINT_PROFILE,
  resolvePrintProfile,
} from "../shared/print-profile.js";
import {
  authClient,
  authUrl,
  findImage,
  findImageFile,
  imageBytes,
  identityFromTokens,
  isConfigured,
  loadCatalog,
  oauth,
  readTokens,
  saveRecipe,
  saveIngredientQualityExceptions,
  saveImageVariant,
  saveTokens,
  uploadImage,
  withRevisions,
} from "./google.js";
import { endSession, sessionAccount, sessionIdentity, sessionCsrf, startSession, revokeAccountSessions, activeSessionDigest } from "./session.js";
import { requestOrigin, publicOrigin, clientIp } from "./origins.js";
import { setStateCookie, takeStateCookie } from "./oauth-state.js";
import { mayUseAccount } from "./family-access.js";
import { accountByGoogle, accountById, accountFromGoogle, refreshGoogleEmail, createHousehold, renameHousehold, registerAccount, updateAccountName, membershipsFor,
  setMembershipVisibility, householdPeople, changeMemberRole, leaveHousehold, removeMember, closeHousehold, linkPerson, unlinkPerson,
  postgresMealPlanStore } from "./households.js";
import { createInvitation, previewInvitation, acceptInvitation, activeInvitations, revokeInvitation, outgoingInvitationStatus } from "./invites.js";
import { readPublishedCatalog, publishedImage, publishCatalog } from "./published-catalog.js";
import { publicCards } from "./public-cards.js";
import { cachedImage, imageEtag, invalidateImage } from "./image-cache.js";
import { normalizeCrop } from "../shared/image-crop.js";
import { recipeForProfile } from "../shared/image-variants.js";
import {
  photoQualityRule,
  photoQualityCheck,
} from "../shared/photo-quality.js";
import { renderSvgPng } from "./render-card-png.js";
import { emailRegistrationReady, registerEmail, verifyEmail, passwordAccount, requestReset, resetPassword, accountWithEmail, linkGoogle, notifySecurityChange } from "./email-auth.js";
import argon2 from "argon2";
import { database, transaction } from "./db.js";
import { googleReauthResult } from "./google-reauth.js";
import { requestChallenge, verifyChallenge, consumeChallenge, cancelChallenge } from "./account-challenge.js";

import { imageDisplayStore } from "./image-display.js";
import { webImageFields, webImageOptions } from "../shared/web-image.js";
import {
  readPrices,
  readPriceMeasures,
  updatePrice,
  updatePriceMeasure,
} from "./prices.js";

const app = express();
const port = Number(process.env.PORT || 4173);
const states = new Map();
const completedStates = new Map();
const pendingGoogleLinks = new Map();
const deckJobs = new Map();
const mealPlan = postgresMealPlanStore;
const imageDisplay = imageDisplayStore(
  process.env.MATRIK_IMAGE_DISPLAY_FILE || undefined,
);
const loginAttempts = new Map();
const developmentLoginAccounts = [
  { key: "admin", email: "admin@matrik.test", systemAdmin: true },
  { key: "member", email: "member@matrik.test", systemAdmin: false },
];
const developmentLoginAvailable = process.env.MATRIK_ENVIRONMENT === "development" &&
  Boolean(process.env.MATRIK_DEV_HOME);
function limitLogin(request) {
  const key = clientIp(request);
  const now = Date.now();
  if (loginAttempts.size > 10_000)
    for (const [ip, item] of loginAttempts) if (item.until < now) loginAttempts.delete(ip);
  const previous = loginAttempts.get(key);
  const item = !previous || previous.until < now ? { count: 0, until: now + 15 * 60_000 } : previous;
  item.count++;
  loginAttempts.set(key, item);
  if (item.count > 15) throw Object.assign(new Error("För många inloggningsförsök. Försök igen senare."), { status: 429 });
}
let imageCatalogCache = null;
function imageCatalog(auth) {
  if (imageCatalogCache && Date.now() - imageCatalogCache.at < 30_000)
    return imageCatalogCache.promise;
  const promise = readPublishedCatalog().then((item) => publicCatalog(item.catalog)).catch((error) => {
    imageCatalogCache = null;
    throw error;
  });
  imageCatalogCache = { at: Date.now(), promise };
  return promise;
}
app.disable("x-powered-by");
app.use((req, res, next) => {
  if (!requestOrigin(req)) return res.status(403).json({ error: "Otillåten Matrik-adress." });
  if (req.path.startsWith("/api/") || req.path.startsWith("/auth/"))
    res.set("Cache-Control", "no-store");
  next();
});
app.use(express.json({ limit: "1mb" }));
function asyncRoute(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}
function sameOrigin(req, res, next) {
  const origin = req.get("origin");
  if (origin && !allowedOrigin(req, origin))
    return res.status(403).json({ error: "Otillåtet ursprung." });
  if (req.method !== "GET" && (!sessionCsrf(req) || req.get("x-matrik-csrf") !== sessionCsrf(req)))
    return res
      .status(403)
      .json({ error: "Säkerhetsnyckel saknas. Ladda om sidan." });
  next();
}
function allowedOrigin(req, origin) {
  return origin === requestOrigin(req) ||
    (process.env.MATRIK_ENVIRONMENT === "development" && process.env.MATRIK_DEV_WEB_PORT &&
      origin === `http://127.0.0.1:${process.env.MATRIK_DEV_WEB_PORT}` &&
      requestOrigin(req) === `http://127.0.0.1:${port}`);
}
function originOnly(req, res, next) {
  if (!allowedOrigin(req, req.get("origin"))) return res.status(403).json({ error: "Otillåtet ursprung." });
  next();
}
async function currentAccount(req) {
  const identity = sessionIdentity(req);
  if (!identity) return null;
  const account = (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(identity.sub) ? await accountById(identity.sub) : null) ||
    await accountByGoogle(identity.sub);
  if (!account || account.disabledAt) return null;
  return allowedAccount(account,identity.email,identity.emailVerified) ? account : null;
}
function allowedAccount(account, identityEmail = "", identityEmailVerified = false) {
  const identity = {sub: account.id, email: account.email || identityEmail,
    emailVerified: Boolean(account.emailVerifiedAt || identityEmailVerified)};
  return mayUseAccount(identity) || Boolean(account.googleSub && mayUseAccount({...identity,sub:account.googleSub}));
}
async function developmentLoginAccount(key) {
  if (!developmentLoginAvailable) return null;
  const selected = developmentLoginAccounts.find((item) => item.key === key);
  if (!selected) return null;
  const { rows: [databaseIdentity] } = await database().query(
    "SELECT current_database() AS name, current_user AS role",
  );
  if (databaseIdentity.name !== "matrik_dev" || databaseIdentity.role !== "matrik_dev_app")
    return null;
  const { rows } = await database().query(
    `SELECT id FROM accounts
     WHERE email=$1 AND test_account=true AND system_admin=$2
       AND email_verified_at IS NOT NULL AND disabled_at IS NULL`,
    [selected.email, selected.systemAdmin],
  );
  const account = rows[0] ? await accountById(rows[0].id) : null;
  if (!account || !account.testAccount || account.disabledAt ||
      account.systemAdmin !== selected.systemAdmin || !allowedAccount(account))
    return null;
  return account;
}
function returnPath(value) {
  return /^\/join\/[A-HJ-NP-Z2-9]{6}$/.test(String(value || "")) || value === "/?settings=konto" ? String(value) : "/";
}
function pendingLinkCookie(req) {
  return req.get("cookie")?.split(";").map((part) => part.trim())
    .find((part) => part.startsWith("matrik_pending_google="))?.slice("matrik_pending_google=".length) || "";
}
function clearPendingLink(res, secure) {
  res.append("Set-Cookie", `matrik_pending_google=; HttpOnly; SameSite=Lax; Path=/auth; Max-Age=0${secure ? "; Secure" : ""}`);
}
app.get("/api/status", asyncRoute(async (req, res) => {
  const account = await currentAccount(req);
  res.set("Cache-Control", "no-store").json({
    configured: isConfigured(requestOrigin(req)), authenticated: Boolean(account),
    recipePreferences: account?.recipePreferences || {},
    accountId: account?.id || null, displayName: account?.displayName || "", language: account?.language || null,
    needsRegistration: Boolean(account && !account.registeredAt),
    systemAdmin: Boolean(account?.systemAdmin),
    memberships: account ? await membershipsFor(account.id) : [],
    driveConfigured: Boolean(process.env.GOOGLE_DRIVE_FOLDER_ID), csrf: sessionCsrf(req),
    emailRegistrationReady: emailRegistrationReady(), testAccount: Boolean(account?.testAccount),
    devLoginAvailable: developmentLoginAvailable,
  });
}));
app.get("/api/invitations/preview/:code", asyncRoute(async (req,res) => {
  const account = await currentAccount(req);
  res.set("Cache-Control", "no-store").json(await previewInvitation(req.params.code, account?.id, clientIp(req)));
}));
app.get("/auth/login", asyncRoute(async (req, res) => {
  try {
    limitLogin(req);
    const state = crypto.randomBytes(24).toString("hex");
    const origin = requestOrigin(req);
    if (process.env.MATRIK_ENVIRONMENT === "development" && !isConfigured(origin)) return res.status(503).json({ error: "Google-inloggning är inte tillgänglig." });
    const redirectUri = `${origin}/auth/callback`;
    const returnTo = returnPath(req.query.return);
    const linkAccountId = req.query.link === "1" ? sessionAccount(req) : null;
    if (req.query.link === "1") {
      if (!linkAccountId) return res.status(401).redirect(`${origin}/?login_error=expired`);
      await transaction((client) => consumeChallenge(client, req, linkAccountId, "link-google"));
    }
    states.set(state, { origin, redirectUri, returnTo, editorial: false, linkAccountId,
      linkSessionDigest: linkAccountId ? activeSessionDigest(req, linkAccountId) : null });
    setTimeout(() => states.delete(state), 10 * 60_000).unref();
    setStateCookie(res, state, origin.startsWith("https:"));
    res.set("Cache-Control", "no-store").redirect(authUrl(state, redirectUri));
  } catch (error) { throw error; }
}));
app.get("/auth/reauth", asyncRoute(async (req, res) => {
  limitLogin(req);
  const account = await currentAccount(req);
  if (!account?.googleSub) return res.status(403).redirect("/?settings=konto&reauth=unavailable");
  const state = crypto.randomBytes(24).toString("hex");
  const nonce = crypto.randomBytes(24).toString("hex");
  const origin = requestOrigin(req);
  const redirectUri = `${origin}/auth/callback`;
  const reauthReturnTo = (await membershipsFor(account.id)).length ? "/?settings=konto" : "/?account=1";
  states.set(state, { origin, redirectUri, reauthAccountId: account.id,
    reauthGoogleSub: account.googleSub, reauthReturnTo, nonce, startedAt: Date.now() });
  setTimeout(() => states.delete(state), 10 * 60_000).unref();
  setStateCookie(res, state, origin.startsWith("https:"));
  res.set("Cache-Control", "no-store").redirect(authUrl(state, redirectUri, false, { nonce }));
}));
app.get("/auth/editorial/login", asyncRoute(async (req,res) => {
  limitLogin(req);
  const account = await currentAccount(req);
  if (!account?.systemAdmin) return res.sendStatus(403);
  const state = crypto.randomBytes(24).toString("hex");
  const origin = requestOrigin(req);
  const redirectUri = `${origin}/auth/callback`;
  states.set(state, { origin, redirectUri, editorial: true, accountId: account.id });
  setTimeout(() => states.delete(state), 10 * 60_000).unref();
  setStateCookie(res, state, origin.startsWith("https:"));
  res.set("Cache-Control", "no-store").redirect(authUrl(state, redirectUri, true));
}));
app.get(
  "/auth/callback",
  asyncRoute(async (req, res) => {
    const state = String(req.query.state || "");
    const login = states.get(state);
    const origin = requestOrigin(req);
    const cookiePresent = req.get("cookie")?.includes("matrik_oauth_state=") || false;
    const cookieMatches = takeStateCookie(req, res, state, origin.startsWith("https:"));
    if (!login || login.origin !== origin || !cookieMatches) {
      const completed = completedStates.get(state);
      const account = completed && await currentAccount(req);
      if (completed && completed.expires > Date.now() && completed.origin === origin && account?.id === completed.accountId)
        return res.set("Cache-Control", "no-store").redirect(`${origin}${completed.returnTo}`);
      console.warn("OAuth callback rejected", { reason: !login ? "missing_or_consumed_state" : login.origin !== origin ? "origin_mismatch" : cookiePresent ? "cookie_mismatch" : "cookie_missing", duplicate: Boolean(completed), authenticated: Boolean(account) });
      return res
        .set("Cache-Control", "no-store")
        .redirect(`${origin}/?login_error=expired`);
    }
    states.delete(state);
    if (req.query.error)
      return res
        .set("Cache-Control", "no-store")
        .redirect(login.reauthAccountId ? `${origin}${login.reauthReturnTo}&reauth=cancelled` : `${origin}/?login_error=cancelled`);
    try {
      const { tokens } = await oauth(login.redirectUri, login.editorial).getToken(
        String(req.query.code || ""),
      );
      const identity = await identityFromTokens(tokens, login.redirectUri, login.editorial);
      if (process.env.MATRIK_ENVIRONMENT === "development" && !login.editorial && !devGoogleAllowed(identity))
        return res.set("Cache-Control", "no-store").redirect(`${origin}/?login_error=not_allowed`);

      if (login.reauthAccountId) {
        const account = await currentAccount(req);
        const result = googleReauthResult(login, account, identity);
        return res.set("Cache-Control", "no-store").redirect(`${origin}${login.reauthReturnTo}&reauth=${result}`);
      }
      if (login.editorial) {
        const account = await currentAccount(req);
        if (!account?.systemAdmin || account.id !== login.accountId) return res.sendStatus(403);
        saveTokens(tokens, identity.sub);
        return res.set("Cache-Control", "no-store").redirect(`${origin}/?admin=1`);
      }
      const current = login.linkAccountId ? await currentAccount(req) : null;
      if (login.linkAccountId && (!current || current.id !== login.linkAccountId ||
        activeSessionDigest(req, current.id) !== login.linkSessionDigest))
        return res.status(403).redirect(`${origin}/?login_error=expired`);
      if (current && login.linkAccountId) {
        await linkGoogle(current.id, identity.sub, identity.email, identity.emailVerified);
        revokeAccountSessions(current.id,req,current.googleSub ? [current.googleSub] : []);
        endSession(req, res, origin.startsWith("https:"));
        startSession(res, current.id, origin.startsWith("https:"), current.email || identity.email, true);
        completedStates.set(state, { origin, accountId: current.id, returnTo: "/?settings=konto", expires: Date.now() + 60_000 });
        setTimeout(() => completedStates.delete(state), 60_000).unref();
        await notifySecurityChange(current.email || identity.email,"Google-konto har kopplats till ditt Matrik-konto").catch(() => {});
        return res.redirect(`${origin}/?settings=konto`);
      }
      let account = await accountByGoogle(identity.sub);
      const sameEmail = !account && identity.emailVerified ? await accountWithEmail(identity.email) : null;
      const approvedExisting = (account || sameEmail) && mayUseAccount({sub:(account || sameEmail).id,
        email:identity.email,emailVerified:identity.emailVerified});
      if (!mayUseAccount(identity) && !approvedExisting)
        return res.set("Cache-Control", "no-store").redirect(`${origin}/?login_error=not_allowed`);
      if (!account) {
        if (sameEmail) {
          const secret = crypto.randomBytes(32).toString("hex");
          pendingGoogleLinks.set(secret, { accountId: sameEmail.id, sub: identity.sub,
            email: identity.email, returnTo: login.returnTo, expires: Date.now() + 10 * 60_000 });
          setTimeout(() => pendingGoogleLinks.delete(secret), 10 * 60_000).unref();
          res.append("Set-Cookie", `matrik_pending_google=${secret}; HttpOnly; SameSite=Lax; Path=/auth; Max-Age=600${origin.startsWith("https:") ? "; Secure" : ""}`);
          return res.redirect(`${origin}/?login_error=link_required`);
        }
        account = await accountFromGoogle(identity.sub, identity.name, identity.email, identity.emailVerified);
      }
      if ((await accountById(account.id))?.disabledAt)
        return res.redirect(`${origin}/?login_error=not_allowed`);
      await refreshGoogleEmail(identity.sub, identity.email, identity.emailVerified);
      endSession(req, res, origin.startsWith("https:"));
      startSession(res, account.id, origin.startsWith("https:"), identity.email, identity.emailVerified);
      completedStates.set(state, { origin, accountId: account.id, returnTo: login.returnTo, expires: Date.now() + 60_000 });
      setTimeout(() => completedStates.delete(state), 60_000).unref();
      res.set("Cache-Control", "no-store").redirect(`${origin}${login.returnTo}`);
    } catch (error) {
      console.error("Google-inloggning misslyckades:", error?.code || error?.status || error?.name || "unknown");
      res
        .set("Cache-Control", "no-store")
        .redirect(login.reauthAccountId ? `${origin}${login.reauthReturnTo}&reauth=failed` : `${origin}/?login_error=${error?.status === 409 ? "identity_conflict" : "exchange"}`);
    }
  }),
);
app.post("/auth/logout", sameOrigin, (req, res) => {
  endSession(req, res, requestOrigin(req).startsWith("https:"));
  res.json({ ok: true });
});
app.post("/auth/email/register", originOnly, asyncRoute(async (req,res) =>
  res.json(await registerEmail(req.body, clientIp(req)))));
app.post("/auth/email/verify", originOnly, asyncRoute(async (req,res) => {
  const id = await verifyEmail(req.body.token,clientIp(req));
  endSession(req,res,requestOrigin(req).startsWith("https:"));
  startSession(res,id,requestOrigin(req).startsWith("https:"));
  res.json({ok:true});
}));
app.post("/auth/email/login", originOnly, asyncRoute(async (req,res) => {
  const id = await passwordAccount(req.body.email,req.body.password,clientIp(req));
  const account = await accountById(id);
  if (!allowedAccount(account))
    return res.status(403).json({error:"Kontot är ännu inte godkänt för Matrik."});
  endSession(req,res,requestOrigin(req).startsWith("https:"));
  startSession(res,id,requestOrigin(req).startsWith("https:"),account.email,true);
  res.json({ok:true,returnTo:returnPath(req.body.returnTo)});
}));
if (developmentLoginAvailable) {
  app.post("/auth/dev/login", originOnly, asyncRoute(async (req,res) => {
    limitLogin(req);
    const account = await developmentLoginAccount(req.body.account);
    if (!account)
      return res.status(403).json({error:"DEV-inloggningen är inte tillgänglig."});
    endSession(req,res,requestOrigin(req).startsWith("https:"));
    startSession(res,account.id,requestOrigin(req).startsWith("https:"),account.email,true);
    res.set("Cache-Control", "no-store").json({ok:true,returnTo:returnPath(req.body.returnTo)});
  }));
}
app.post("/auth/email/forgot", originOnly, asyncRoute(async (req,res) =>
  res.json(await requestReset(req.body.email,clientIp(req),req.body.returnTo))));
app.post("/auth/email/reset", originOnly, asyncRoute(async (req,res) => {
  const id = await resetPassword(req.body.token,req.body.password,clientIp(req));
  const account = await accountById(id);
  revokeAccountSessions(id,null,account?.googleSub ? [account.googleSub] : []);
  endSession(req,res,requestOrigin(req).startsWith("https:"));
  await notifySecurityChange(account?.email,"Ditt Matrik-lösenord har återställts").catch(() => {});
  res.json({ok:true});
}));
app.post("/auth/link-google", originOnly, asyncRoute(async (req,res) => {
  const secret = pendingLinkCookie(req);
  const pending = pendingGoogleLinks.get(secret);
  if (!pending || pending.expires < Date.now()) return res.status(400).json({error:"Kopplingen har gått ut. Försök igen."});
  const id = await passwordAccount(pending.email,req.body.password,clientIp(req));
  if (id !== pending.accountId) return res.status(401).json({error:"Fel lösenord."});
  await linkGoogle(id,pending.sub,pending.email,true);
  revokeAccountSessions(id);
  await notifySecurityChange(pending.email,"Google-konto har kopplats till ditt Matrik-konto").catch(() => {});
  pendingGoogleLinks.delete(secret);
  endSession(req,res,requestOrigin(req).startsWith("https:"));
  startSession(res,id,requestOrigin(req).startsWith("https:"),pending.email,true);
  clearPendingLink(res,requestOrigin(req).startsWith("https:"));
  res.json({ok:true,returnTo:pending.returnTo});
}));
app.use("/api", asyncRoute(async (req, res, next) => {
  const account = await currentAccount(req);
  if (!account) return res.status(401).set("Cache-Control", "no-store").json({ error: "Logga in igen för att fortsätta." });
  req.account = account;
  if (!account.registeredAt && !["/account/register", "/account/language"].includes(req.path))
    return res.status(403).json({ error: "Slutför registreringen först." });
  next();
}));
function systemAdmin(req, res, next) {
  if (!req.account?.systemAdmin) return res.status(403).json({ error: "Systemadministratör krävs." });
  next();
}
app.post("/api/account/register", sameOrigin, asyncRoute(async (req,res) => {
  res.json(await registerAccount(req.account.id, req.body.displayName));
}));
app.patch("/api/account", sameOrigin, asyncRoute(async (req,res) => {
  res.json(await updateAccountName(req.account.id, req.body.displayName));
}));
app.patch("/api/account/recipe-preferences", sameOrigin, asyncRoute(async (req, res) => {
  if (!validRecipePreferencesPatch(req.body))
    return res.status(422).json({ error: "Ogiltiga receptinställningar." });
  const { rows } = await database().query(
    `UPDATE accounts SET recipe_preferences=CASE
       WHEN COALESCE((recipe_preferences || $2::jsonb)->>'quickEnabled','false')='true'
        AND jsonb_array_length(COALESCE((recipe_preferences || $2::jsonb)->'quickLanguages','[]'::jsonb)) < 2
       THEN (recipe_preferences || $2::jsonb) || '{"quickEnabled":false}'::jsonb
       ELSE recipe_preferences || $2::jsonb END
       WHERE id=$1 RETURNING recipe_preferences`,
    [req.account.id, JSON.stringify(req.body)],
  );
  res.set("Cache-Control", "no-store").json(rows[0].recipe_preferences);
}));
app.patch("/api/account/language", sameOrigin, asyncRoute(async (req,res) => {
  const language = req.body?.language;
  if (!languages.some(item => item.code === language))
    return res.status(422).json({ error: "Ogiltigt språk." });
  const { rows } = await database().query(
    "UPDATE accounts SET language=$2 WHERE id=$1 RETURNING language",
    [req.account.id, language],
  );
  res.set("Cache-Control", "no-store").json(rows[0]);
}));
app.get("/api/account/login-methods", asyncRoute(async (req,res) => {
  const account = await accountById(req.account.id);
  res.json({ google: Boolean(account.googleSub), password: Boolean(account.passwordHash),
    email: account.email || "", googleEmail: account.googleEmail || "", testAccount: account.testAccount });
}));
app.post("/api/account/challenge", sameOrigin, asyncRoute(async (req,res) =>
  res.json(await requestChallenge(req, req.account, req.body?.action, clientIp(req)))));
app.post("/api/account/challenge/verify", sameOrigin, asyncRoute(async (req,res) => {
  const result = await verifyChallenge(req, req.account.id, req.body?.action, req.body?.code, clientIp(req));
  if (!result.ok) return res.status(400).json({error:"Fel kod. Försök igen."});
  res.json(result);
}));
app.post("/api/account/challenge/cancel", sameOrigin, asyncRoute(async (req,res) =>
  res.json(await cancelChallenge(req, req.account.id, req.body?.action))));
app.post("/api/account/reauth", sameOrigin, asyncRoute(async (req,res) => {
  limitLogin(req);
  const account = await accountById(req.account.id);
  const verified = account.passwordHash && await argon2.verify(account.passwordHash,String(req.body.password || ""));
  if (!verified) return res.status(401).json({error:"Fel lösenord."});
  endSession(req,res,requestOrigin(req).startsWith("https:"));
  startSession(res,account.id,requestOrigin(req).startsWith("https:"),account.email,true);
  res.json({ok:true});
}));
app.post("/api/account/password", sameOrigin, asyncRoute(async (req,res) => {
  limitLogin(req);
  const account = await accountById(req.account.id);
  const password = req.body.password;
  if (typeof password !== "string" || password.length < 12 || Buffer.byteLength(password) > 1024)
    return res.status(422).json({error:"Använd minst 12 tecken (högst 1024 byte)."});
  const email = account.email;
  if (!email || !account.emailVerifiedAt)
    return res.status(403).json({error:"En verifierad e-postadress krävs."});
  const existing = await accountWithEmail(email);
  if (existing && existing.id !== account.id)
    return res.status(409).json({error:"E-postadressen används redan av ett annat konto."});
  const hash = await argon2.hash(password,{type:argon2.argon2id});
  await transaction(async (client) => {
    await client.query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE", [account.id]);
    await consumeChallenge(client, req, account.id, "password");
    await client.query("UPDATE accounts SET password_hash=$2 WHERE id=$1",[account.id,hash]);
  });
  revokeAccountSessions(account.id,req,account.googleSub ? [account.googleSub] : []);
  await notifySecurityChange(email,account.passwordHash ? "Ditt Matrik-lösenord har ändrats" : "Lösenord har lagts till på ditt Matrik-konto").catch(() => {});
  res.json({ok:true});
}));
app.delete("/api/account/login-methods/:method", sameOrigin, asyncRoute(async (req,res) => {
  limitLogin(req);
  const method = req.params.method;
  if (!['google','password'].includes(method)) return res.sendStatus(404);
  const account = await accountById(req.account.id);
  if (!account.googleSub || !account.passwordHash)
    return res.status(409).json({error:"Den sista inloggningsmetoden kan inte tas bort."});
  const assignment = method === 'google' ? 'google_sub=NULL, google_email=NULL' : 'password_hash=NULL';
  const changed = await transaction(async (client) => {
    await client.query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE", [account.id]);
    await consumeChallenge(client, req, account.id, `remove-${method}`);
    return client.query(`UPDATE accounts SET ${assignment} WHERE id=$1 AND google_sub IS NOT NULL AND password_hash IS NOT NULL`,[account.id]);
  });
  if (!changed.rowCount) return res.status(409).json({error:"Den sista inloggningsmetoden kan inte tas bort."});
  revokeAccountSessions(account.id,req,account.googleSub ? [account.googleSub] : []);
  await notifySecurityChange(account.email,`Inloggningsmetoden ${method === 'google' ? 'Google' : 'lösenord'} har tagits bort från ditt Matrik-konto`).catch(() => {});
  res.json({ok:true});
}));
app.get("/api/households", asyncRoute(async (req,res) => res.json(await membershipsFor(req.account.id))));
app.post("/api/households", sameOrigin, asyncRoute(async (req,res) => res.status(201).json(await createHousehold(req.account.id,req.body.name))));
app.patch("/api/households/:id", sameOrigin, asyncRoute(async (req,res) =>
  res.json(await renameHousehold(req.account.id, req.params.id, req.body.name))));
app.patch("/api/households/:id/visibility", sameOrigin, asyncRoute(async (req,res) => {
  await setMembershipVisibility(req.account.id,req.params.id,req.body.visible); res.json({ok:true});
}));
app.get("/api/households/:id/people", asyncRoute(async (req,res) => res.json(await householdPeople(req.account.id,req.params.id))));
app.patch("/api/households/:id/members/:membershipId", sameOrigin, asyncRoute(async (req,res) => {
  await changeMemberRole(req.account.id,req.params.id,req.params.membershipId,req.body.role); res.json({ok:true});
}));
app.delete("/api/households/:id/members/:membershipId", sameOrigin, asyncRoute(async (req,res) => {
  await removeMember(req.account.id,req.params.id,req.params.membershipId); res.json({ok:true});
}));
app.delete("/api/households/:id/membership", sameOrigin, asyncRoute(async (req,res) => {
  await leaveHousehold(req.account.id,req.params.id); res.json({ok:true});
}));
app.post("/api/households/:id/close", sameOrigin, asyncRoute(async (req,res) => {
  await closeHousehold(req.account.id,req.params.id,req.body.confirmation); res.json({ok:true});
}));
app.post("/api/households/:id/people/:personId/link", sameOrigin, asyncRoute(async (req,res) => {
  await linkPerson(req.account.id,req.params.id,req.params.personId); res.json({ok:true});
}));
app.delete("/api/households/:id/people/:personId/link", sameOrigin, asyncRoute(async (req,res) => {
  await unlinkPerson(req.account.id,req.params.id,req.params.personId); res.json({ok:true});
}));
app.get("/api/households/:id/invitations", asyncRoute(async (req,res) => res.json(await activeInvitations(req.account.id,req.params.id))));
app.get("/api/invitations/outgoing", asyncRoute(async (req,res) =>
  res.set("Cache-Control", "no-store").json(await outgoingInvitationStatus(req.account.id))));
app.post("/api/households/:id/invitations", sameOrigin, asyncRoute(async (req,res) => {
  const origin = publicOrigin || requestOrigin(req);
  res.status(201).json(await createInvitation(req.account.id,req.params.id,req.body.role,req.body.preparedPersonId,origin));
}));
app.delete("/api/households/:id/invitations/:invitationId", sameOrigin, asyncRoute(async (req,res) => {
  await revokeInvitation(req.account.id,req.params.id,req.params.invitationId); res.json({ok:true});
}));
app.post("/api/invitations/accept", sameOrigin, asyncRoute(async (req,res) => {
  res.json(await acceptInvitation(req.body.code,req.account.id,clientIp(req),req.body.linkPersonConfirmed,req.body.showPrevious));
}));
app.get("/api/admin/public-cards", sameOrigin, systemAdmin, asyncRoute(async (req, res) =>
  res.set("Cache-Control", "no-store").json({ ids: await publicCards.selection() })));
app.put("/api/admin/public-cards/:id", sameOrigin, systemAdmin, asyncRoute(async (req, res) =>
  res.set("Cache-Control", "no-store").json({ ids: await publicCards.setSelected(req.params.id, req.body.selected) })));

app.post("/api/admin/publish", sameOrigin, systemAdmin, asyncRoute(async (req,res) => {
  const result = await publishCatalog(); imageCatalogCache = null; res.json(result);
}));
app.get("/api/admin/quantity-config", sameOrigin, systemAdmin, asyncRoute(async (req,res) =>
  res.set("Cache-Control","no-store").json(await readQuantityConfig())));
app.get("/api/admin/quantity-config/versions", sameOrigin, systemAdmin, asyncRoute(async (req,res) =>
  res.set("Cache-Control","no-store").json(await listQuantityVersions())));
app.put("/api/admin/quantity-config", sameOrigin, systemAdmin, asyncRoute(async (req,res) => {
  const catalog=publicCatalog((await readPublishedCatalog()).catalog);
  try { validateAnnotations(catalog, req.body.config?.annotations); }
  catch (error) { throw Object.assign(error, { status: 422 }); }
  for (const [id,sets] of Object.entries(req.body.config?.instructions || {})) {
    const recipe=catalog.recipes.find(r=>r.id===id);
    if (!recipe) throw Object.assign(new Error("Recept saknas."),{status:422});
    try { validateInstructionSets(recipe,sets); }
    catch (error) { throw Object.assign(error,{status:422}); }
  }
  const result=await saveQuantityConfig(req.body.revision,req.body.config,req.account.id);
  setQuantityConfig(result.config);
  res.json(result);
}));
app.get(
  "/api/catalog",
  sameOrigin,
  asyncRoute(async (req, res) => {
    const catalog = publicCatalog({ ...(await readPublishedCatalog()).catalog,
      prices: readPrices(), priceMeasures: readPriceMeasures() });
    const displayFocus = imageDisplay.read();
    const quantity = await readQuantityConfig();
    setQuantityConfig(quantity.config);
    res.set("Cache-Control", "no-store");
    res.json({
      recipes: catalog.recipes.map((recipe) => ({
        ...recipe,
        ...webImageFields(recipe, displayFocus[recipe.id]),
      })),
      quantity,
      ingredientOptions: catalog.ingredientOptions,
      prices: catalog.prices, priceMeasures: catalog.priceMeasures,
      preparationOptions: catalog.preparationOptions,
      schema: catalog.schema,
    });
  }),
);
app.put(
  "/api/ingredients/:id/price",
  sameOrigin,
  systemAdmin,
  asyncRoute(async (req, res) => {
    const catalog = (await readPublishedCatalog()).catalog;
    if (!catalog.ingredientOptions.some((item) => item.id === req.params.id))
      return res.sendStatus(404);
    const reference = updatePrice(req.params.id, req.body);
    res.set("Cache-Control", "no-store").json({ reference });
  }),
);
app.put(
  "/api/ingredients/:id/price-measure",
  sameOrigin,
  systemAdmin,
  asyncRoute(async (req, res) => {
    const catalog = (await readPublishedCatalog()).catalog;
    if (!catalog.ingredientOptions.some((item) => item.id === req.params.id))
      return res.sendStatus(404);
    const measure = updatePriceMeasure(req.params.id, req.body);
    res.set("Cache-Control", "no-store").json({ measure });
  }),
);
app.put(
  "/api/recipes/:id/display",
  sameOrigin,
  systemAdmin,
  asyncRoute(async (req, res) => {
    const recipe = (await imageCatalog()).recipes.find(
      (item) => item.id === req.params.id,
    );
    if (!recipe) return res.sendStatus(404);
    try {
      const saved = imageDisplay.updateSelection(recipe, req.body);
      const display = webImageFields(recipe, saved);
      res.set("Cache-Control", "no-store").json({ focus: display.webImageFocus, display });
    } catch (error) {
      error.status = 422;
      throw error;
    }
  }),
);
app.get(
  "/api/households/:householdId/meal-plan",
  sameOrigin,
  asyncRoute(async (req, res) => {
    res.set("Cache-Control", "no-store").json(await mealPlan.read(req.account.id,req.params.householdId));
  }),
);
app.post(
  "/api/households/:householdId/meal-plan",
  sameOrigin,
  asyncRoute(async (req, res) => {
    const { revision, action, operationId, generatedIds } = req.body;
    try {
      const plan = await mealPlan.update(
        req.account.id, req.params.householdId,
        revision,
        action,
        async (type, current) => {
          const recipes=householdRecipes((await imageCatalog()).recipes, current);
          setQuantityConfig((await readQuantityConfig()).config);
          return recipes;
        },
        operationId,
        generatedIds,
      );
      res.set("Cache-Control", "no-store").json(plan);
    } catch (error) {
      if (!error.plan) throw error;
      res.status(409).json({ error: error.message, plan: error.plan });
    }
  }),
);
app.put("/api/admin/ingredients/:id/quality-exceptions", sameOrigin, systemAdmin, asyncRoute(async (req, res) => {
  const { config } = await readQuantityConfig();
  const item = await saveIngredientQualityExceptions(authClient(), req.params.id, req.body.entries, config,
    crypto.createHash("sha256").update(String(req.account.id)).digest("hex").slice(0, 16), req.body.expected);
  const publication = await publishCatalog({ imageRecipeIds: [] });
  imageCatalogCache = null;
  res.json({ item, webCardsWarning: publication.webCards?.warning });
}));
app.put(
  "/api/recipes/:id",
  sameOrigin,
  systemAdmin,
  asyncRoute(async (req, res) => {
    if (req.params.id !== req.body.id)
      throw Object.assign(new Error("Rätt-ID kan inte ändras."), {
        status: 422,
      });
    const { config } = await readQuantityConfig();
    const errors = checkRecipe(req.body, { config, allowNewIngredients: true }).filter(i => i.severity === "error");
    if (errors.length) throw Object.assign(new Error(errors.map(i => i.message).join(" ")), { status: 422 });
    const result = await saveRecipe(authClient(), req.params.id, req.body, {
      config, reviewer: crypto.createHash("sha256").update(String(req.account.id)).digest("hex").slice(0, 16),
    });
    const publication = await publishCatalog({ imageRecipeIds:[req.params.id] });
    imageCatalogCache = null;
    res.json({ ...publicRecipe(result), webCardsWarning: publication.webCards?.warning });
  }),
);
app.get(
  "/api/recipes/:id/image",
  sameOrigin,
  asyncRoute(async (req, res) => {
    let variantId = "base";
    if (req.query.image !== undefined) {
      const recipe = (await imageCatalog()).recipes.find((item) => item.id === req.params.id);
      const option = recipe && webImageOptions(recipe).find((item) => item.imageId === req.query.image);
      if (!option) return res.sendStatus(404);
      variantId = option.imageId === recipe.imageId ? "base" : option.variantId;
    }
    const file = await publishedImage(req.params.id, variantId);
    if (!file) return res.sendStatus(404);
    const size = ["thumb", "display"].includes(req.query.size)
      ? req.query.size
      : "original";
    const sourceEtag = `"${file.etag}"`;
    res.set({
      "Content-Type": size === "original" ? file.mimeType : "image/webp",
      "Cache-Control": "private, max-age=60, must-revalidate",
      ETag:
        size === "original"
          ? sourceEtag
          : `${sourceEtag.slice(0, -1)}-${size}"`,
    });
    if (req.fresh) return res.status(304).end();
    const bytes = file.bytes;
    if (size === "original") return res.send(bytes);
    const optimized = await cachedImage(
      { id: `${file.etag}:${size}`, modifiedTime: file.etag },
      () =>
        sharp(bytes)
          .resize({
            width: size === "thumb" ? 400 : 1200,
            withoutEnlargement: true,
          })
          .webp({ quality: size === "thumb" ? 76 : 84 })
          .toBuffer(),
    );
    res.send(optimized);
  }),
);
app.get(
  "/api/recipes/:id/images/:variantId",
  sameOrigin,
  asyncRoute(async (req, res) => {
    const file = await publishedImage(req.params.id, req.params.variantId);
    if (!file) return res.sendStatus(404);
    res.set({
      "Content-Type": file.mimeType,
      "Cache-Control": "private, max-age=60, must-revalidate",
      ETag: `"${file.etag}"`,
    });
    if (req.fresh) return res.status(304).end();
    res.send(file.bytes);
  }),
);
app.put(
  "/api/recipes/:id/images/:variantId",
  sameOrigin,
  systemAdmin,
  asyncRoute(async (req, res) => {
    const recipe = await saveImageVariant(authClient(), req.params.id, {
      ...req.body,
      id: req.params.variantId,
    });
    const publication = await publishCatalog({ imageRecipeIds:[req.params.id] });
    imageCatalogCache = null;
    res.json({ ...recipe, webCardsWarning: publication.webCards?.warning });
  }),
);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter(req, file, cb) {
    cb(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype));
  },
});
app.post(
  "/api/recipes/:id/image",
  sameOrigin,
  systemAdmin,
  upload.single("image"),
  asyncRoute(async (req, res) => {
    if (!req.file)
      throw Object.assign(
        new Error("Välj en JPEG-, PNG- eller WebP-bild (max 15 MB)."),
        { status: 422 },
      );
    await sharp(req.file.buffer).metadata();
    const auth = authClient();
    const recipe = (await loadCatalog(auth)).recipes.find(
      (r) => r.id === req.params.id,
    );
    if (!recipe) return res.sendStatus(404);
    const imageId = await uploadImage(auth, recipe, req.file);
    await invalidateImage(imageId);
    const meta = await sharp(req.file.buffer).metadata();
    const updated = await saveImageVariant(auth, recipe.id, {
      id: crypto.randomUUID(),
      fileId: imageId,
      width: meta.width,
      height: meta.height,
      selected: true,
      printProfile: { id: req.body.printProfile || "mpc-poker" },
      description: req.body.description || "",
    });
    const publication = await publishCatalog({ imageRecipeIds:[recipe.id] });
    imageCatalogCache = null;
    res.json({ imageId, recipe: publicRecipe(updated), webCardsWarning: publication.webCards?.warning });
  }),
);
async function exportRecipe(req) {
  const recipe = req.body;
  if (!recipe?.id || !recipe?.name)
    throw Object.assign(new Error("Recept saknas."), { status: 422 });
  recipe.frontStyle ||= "panel";
  if (!FRONT_STYLES.some((style) => style.id === recipe.frontStyle))
    throw Object.assign(new Error("Okänd framsidesvariant."), { status: 422 });
  recipe.printProfile ||= DEFAULT_PRINT_PROFILE;
  try {
    resolvePrintProfile(recipe.printProfile);
  } catch (error) {
    throw Object.assign(error, { status: 422 });
  }
  const auth = authClient();
  const selectedRecipe = (await loadCatalog(auth)).recipes.find(
    (r) => r.id === recipe.id,
  );
  if (!selectedRecipe)
    throw Object.assign(new Error("Recept saknas."), { status: 404 });
  const selectedForFormat = recipeForProfile(
    selectedRecipe,
    recipe.printProfile,
  );
  recipe.imageId = selectedForFormat.imageId;
  recipe.imageCrop =
    recipe.selectedImageVariantId === selectedForFormat.selectedImageVariantId
      ? recipe.imageCrop
      : selectedForFormat.imageCrop;
  recipe.imageWidth = selectedForFormat.imageWidth;
  recipe.imageHeight = selectedForFormat.imageHeight;
  const file = await findImageFile(auth, recipe);
  if (file) {
    const bytes = await cachedImage(file, async () => {
      const data = await imageBytes(auth, file.id);
      await sharp(data).metadata();
      return data;
    });
    const meta = await sharp(bytes).metadata();
    if (
      !meta.width ||
      !meta.height ||
      !photoQualityCheck(
        recipe,
        recipe.printProfile,
        meta.width,
        meta.height,
        recipe.imageCrop,
      ).possible
    )
      throw Object.assign(
        new Error(
          "Bilden har för låg originalupplösning för vald tryckprofil.",
        ),
        { status: 422 },
      );
    if (recipe.imageCrop)
      recipe.imageCrop = normalizeCrop(
        recipe.imageCrop,
        meta.width,
        meta.height,
        photoQualityRule(recipe, recipe.printProfile, meta.width, meta.height)
          .profile,
      );
    recipe.imageWidth = meta.width;
    recipe.imageHeight = meta.height;
    recipe.imageDataUrl = `data:image/${meta.format === "jpeg" ? "jpeg" : meta.format};base64,${bytes.toString("base64")}`;
  }
  const issues = validateCard(recipe, recipe.printProfile);
  if (issues.some((x) => x.level === "error"))
    throw Object.assign(
      new Error(
        issues
          .filter((x) => x.level === "error")
          .map((x) => x.message)
          .join(" "),
      ),
      { status: 422 },
    );
  return recipe;
}
async function png(recipe, side) {
  return renderSvgPng(
    renderCard(recipe, side, {
      frontStyle: recipe.frontStyle,
      printProfile: recipe.printProfile,
    }),
    recipe.printProfile,
  );
}
app.post(
  "/api/export/png/:side",
  sameOrigin,
  systemAdmin,
  asyncRoute(async (req, res) => {
    if (!["front", "back"].includes(req.params.side))
      return res.sendStatus(404);
    const recipe = await exportRecipe(req);
    res.set({
      "Content-Type": "image/png",
      "Content-Disposition": `attachment; filename="${recipe.id}-${recipe.printProfile.id}-${req.params.side}.png"`,
      "Cache-Control": "no-store",
    });
    res.send(await png(recipe, req.params.side));
  }),
);
app.post(
  "/api/export/proof",
  sameOrigin,
  systemAdmin,
  asyncRoute(async (req, res) => {
    const recipe = await exportRecipe(req);
    const profile = resolvePrintProfile(recipe.printProfile);
    const [front, back] = await Promise.all([
      png(recipe, "front"),
      png(recipe, "back"),
    ]);
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const width = (profile.widthMm * 72) / 25.4,
      height = (profile.heightMm * 72) / 25.4;
    if (width > 595.28 - 84 || height > 841.89 - 120)
      throw Object.assign(
        new Error("Tryckprofilen är för stor för A4 proof."),
        {
          status: 422,
        },
      );
    const y = 841.89 - 70 - height;
    const bothFit = 2 * width + 130 <= 595.28;
    const frontImage = await pdf.embedPng(front);
    const backImage = await pdf.embedPng(back);
    for (const [index, image, label] of [
      [0, frontImage, "Framsida"],
      [1, backImage, "Baksida"],
    ]) {
      const page =
        index === 0 || !bothFit
          ? pdf.addPage([595.28, 841.89])
          : pdf.getPages()[0];
      const x = bothFit
        ? index === 0
          ? 65
          : 595.28 - 65 - width
        : (595.28 - width) / 2;
      page.drawImage(image, { x, y, width, height });
      page.drawText(label, {
        x,
        y: y - 20,
        size: 10,
        font,
        color: rgb(0.25, 0.3, 0.26),
      });
      if (index === 1 || !bothFit)
        page.drawText(
          `${recipe.id} - ${profile.widthMm} x ${profile.heightMm} mm inklusive utfall - ${profile.dpi} dpi - skriv ut i 100 %`,
          { x: 42, y: 30, size: 9, font },
        );
    }
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${recipe.id}-proof.pdf"`,
      "Cache-Control": "no-store",
    });
    res.send(Buffer.from(await pdf.save()));
  }),
);
app.post("/api/export/deck", sameOrigin, systemAdmin, (req, res) => {
  if (!readTokens())
    return res.status(401).json({ error: "Logga in hos Google först." });
  const format = req.body?.format;
  if (!["poker", "tarot"].includes(format))
    return res.status(422).json({ error: "Välj poker eller tarot." });
  if ([...deckJobs.values()].some((item) => item.status === "running"))
    return res.status(409).json({ error: "En kortlek exporteras redan." });
  const id = crypto.randomUUID();
  const out = path.resolve(
    ".local",
    "print",
    `${format}-${new Date().toISOString().replaceAll(/[:.]/g, "-")}-${id.slice(0, 8)}`,
  );
  const job = {
    id,
    format,
    out,
    status: "running",
    progress: "Startar…",
    error: "",
  };
  deckJobs.set(id, job);
  const child = spawn(
    process.execPath,
    ["scripts/export-print-deck.js", "--format", format, "--out", out],
    { cwd: process.cwd(), env: process.env },
  );
  child.stdout.on("data", (chunk) => {
    job.progress = String(chunk).trim().split("\n").at(-1);
  });
  child.stderr.on("data", (chunk) => {
    job.error = (job.error + String(chunk)).slice(-4000);
  });
  child.on("error", (error) => {
    job.status = "error";
    job.error = error.message;
  });
  child.on("close", (code) => {
    if (job.status !== "running") return;
    job.status = code === 0 ? "done" : "error";
    if (code !== 0 && !job.error) job.error = `Exporten avbröts (${code}).`;
  });
  res.status(202).json(job);
});
app.get("/api/export/deck/:id", sameOrigin, systemAdmin, (req, res) => {
  const job = deckJobs.get(req.params.id);
  if (!job) return res.sendStatus(404);
  res.set("Cache-Control", "no-store").json(job);
});
app.get("/api/export/deck/:id/zip", sameOrigin, systemAdmin, (req, res) => {
  const job = deckJobs.get(req.params.id);
  if (!job || job.status !== "done") return res.sendStatus(404);
  res.set({
    "Content-Type": "application/zip",
    "Content-Disposition": `attachment; filename="matrik-${job.format}-${job.id.slice(0, 8)}.zip"`,
    "Cache-Control": "no-store",
  });
  const child = spawn(
    "zip",
    ["-q", "-r", "-", "cards", "manifest.json", "checklista.csv"],
    { cwd: job.out },
  );
  child.stdout.pipe(res);
  child.stderr.on("data", (chunk) => console.error(String(chunk)));
  child.on("error", (error) => {
    console.error(error);
    if (!res.headersSent) res.status(500).end("ZIP kunde inte skapas.");
    else res.destroy(error);
  });
  res.on("close", () => child.kill());
});
// Public assets are served only while referenced by the current published catalog and selection.
app.get("/card-previews/manifest.json", asyncRoute(async (req, res) => {
  const { sourceStamp, ...manifest } = await publicCards.currentManifest();
  res.set("Cache-Control", "no-cache").json({ ...manifest,
    ...(process.env.MATRIK_ENVIRONMENT === "development" ? { minimumCards: 2 } : {}) });
}));
app.get("/card-previews/:filename", asyncRoute(async (req, res) => {
  const file = await publicCards.asset(req.params.filename);
  if (!file) return res.sendStatus(404);
  res.set("Cache-Control", "public, max-age=31536000, immutable").sendFile(file);
}));

const dist = path.resolve("dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist, {
    setHeaders(res, file) {
      if (path.dirname(file) !== path.join(dist, "card-previews")) return;
      if (/^[a-f0-9]{64}\.webp$/.test(path.basename(file)))
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      else if (path.basename(file) === "manifest.json")
        res.setHeader("Cache-Control", "no-cache");
    },
  }));
  app.get("*", (req, res) => res.sendFile(path.join(dist, "index.html")));
}
app.use((error, req, res, next) => {
  const status = error.status || (error.code === 401 ? 401 : 500);
  console.error(error);
  if (res.headersSent) return next(error);
  res.status(status).json({
    error:
      status >= 500
        ? "Ett serverfel uppstod. Försök igen eller kontakta den som sköter Matrik."
        : error.message,
  });
});
// The previous server is stopped by deployment before this process starts.
// Complete the backfill and turn on enforcement atomically before accepting requests.
if (process.env.MATRIK_DATABASE_URL) {
  const { database } = await import("./db.js");
  await database().query("SELECT activate_membership_people()");
}
// Rebuild after a code release so changes to the shared card design take effect.
try { await publicCards.rebuild(); }
catch (error) { console.error("Webbkort kunde inte förberedas:", error.message); }
app.listen(port, "127.0.0.1", () =>
  console.log(`Matrik API på http://127.0.0.1:${port}`),
);
