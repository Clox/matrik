import "dotenv/config";
import express from "express";
import multer from "multer";
import crypto from "node:crypto";
import path from "node:path";
import fs from "node:fs";
import { spawn } from "node:child_process";
import sharp from "sharp";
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
  saveImageVariant,
  saveTokens,
  uploadImage,
  withRevisions,
} from "./google.js";
import { endSession, sessionAccount, sessionIdentity, sessionCsrf, startSession } from "./session.js";
import { requestOrigin, publicOrigin, clientIp } from "./origins.js";
import { setStateCookie, takeStateCookie } from "./oauth-state.js";
import { mayUseAccount } from "./family-access.js";
import { accountByGoogle, accountFromGoogle, createHousehold, renameHousehold, registerAccount, updateAccountName, membershipsFor,
  setMembershipVisibility, householdPeople, changeMemberRole, leaveHousehold, removeMember, closeHousehold, linkPerson, unlinkPerson,
  postgresMealPlanStore } from "./households.js";
import { createInvitation, previewInvitation, acceptInvitation, activeInvitations, revokeInvitation } from "./invites.js";
import { readPublishedCatalog, publishedImage, publishCatalog } from "./published-catalog.js";
import { cachedImage, imageEtag, invalidateImage } from "./image-cache.js";
import { normalizeCrop } from "../shared/image-crop.js";
import { recipeForProfile } from "../shared/image-variants.js";
import {
  photoQualityRule,
  photoQualityCheck,
} from "../shared/photo-quality.js";
import { renderSvgPng } from "./render-card-png.js";

import { imageDisplayStore } from "./image-display.js";
import {
  readPrices,
  readPriceMeasures,
  updatePrice,
  updatePriceMeasure,
} from "./prices.js";

const app = express();
const port = Number(process.env.PORT || 4173);
const states = new Map();
const deckJobs = new Map();
const mealPlan = postgresMealPlanStore;
const imageDisplay = imageDisplayStore(
  process.env.MATRIK_IMAGE_DISPLAY_FILE || undefined,
);
const loginAttempts = new Map();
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
  const promise = readPublishedCatalog().then((item) => item.catalog).catch((error) => {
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
  if (origin && origin !== requestOrigin(req))
    return res.status(403).json({ error: "Otillåtet ursprung." });
  if (req.method !== "GET" && (!sessionCsrf(req) || req.get("x-matrik-csrf") !== sessionCsrf(req)))
    return res
      .status(403)
      .json({ error: "Säkerhetsnyckel saknas. Ladda om sidan." });
  next();
}
app.get("/api/status", asyncRoute(async (req, res) => {
  const account = mayUseAccount(sessionIdentity(req)) ? await accountByGoogle(sessionAccount(req)) : null;
  res.set("Cache-Control", "no-store").json({
    configured: isConfigured(), authenticated: Boolean(account),
    accountId: account?.id || null, displayName: account?.displayName || "",
    needsRegistration: Boolean(account && !account.registeredAt),
    systemAdmin: Boolean(account?.systemAdmin),
    memberships: account ? await membershipsFor(account.id) : [],
    driveConfigured: Boolean(process.env.GOOGLE_DRIVE_FOLDER_ID), csrf: sessionCsrf(req),
  });
}));
app.get("/api/invitations/preview/:code", asyncRoute(async (req,res) => {
  const account = mayUseAccount(sessionIdentity(req)) ? await accountByGoogle(sessionAccount(req)) : null;
  res.set("Cache-Control", "no-store").json(await previewInvitation(req.params.code, account?.id, clientIp(req)));
}));
app.get("/auth/login", (req, res, next) => {
  try {
    limitLogin(req);
    const state = crypto.randomBytes(24).toString("hex");
    const origin = requestOrigin(req);
    const redirectUri = `${origin}/auth/callback`;
    const returnTo = /^\/join\/[A-HJ-NP-Z2-9]{6}$/.test(String(req.query.return || ""))
      ? String(req.query.return) : "/";
    states.set(state, { origin, redirectUri, returnTo, editorial: false });
    setTimeout(() => states.delete(state), 10 * 60_000).unref();
    setStateCookie(res, state, origin.startsWith("https:"));
    res.set("Cache-Control", "no-store").redirect(authUrl(state, redirectUri));
  } catch (error) {
    next(error);
  }
});
app.get("/auth/editorial/login", asyncRoute(async (req,res) => {
  limitLogin(req);
  const account = mayUseAccount(sessionIdentity(req)) ? await accountByGoogle(sessionAccount(req)) : null;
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
    const login = states.get(String(req.query.state || ""));
    const origin = requestOrigin(req);
    if (!login || login.origin !== origin || !takeStateCookie(req, res, String(req.query.state || ""), origin.startsWith("https:")))
      return res
        .set("Cache-Control", "no-store")
        .redirect(`${origin}/?login_error=expired`);
    states.delete(String(req.query.state));
    if (req.query.error)
      return res
        .set("Cache-Control", "no-store")
        .redirect(`${origin}/?login_error=cancelled`);
    try {
      const { tokens } = await oauth(login.redirectUri, login.editorial).getToken(
        String(req.query.code || ""),
      );
      const identity = await identityFromTokens(tokens, login.redirectUri, login.editorial);
      if (login.editorial) {
        const account = mayUseAccount(sessionIdentity(req)) ? await accountByGoogle(sessionAccount(req)) : null;
        if (!account?.systemAdmin || account.id !== login.accountId) return res.sendStatus(403);
        saveTokens(tokens, identity.sub);
        return res.set("Cache-Control", "no-store").redirect(`${origin}/?admin=1`);
      }
      if (!mayUseAccount(identity))
        return res.set("Cache-Control", "no-store").redirect(`${origin}/?login_error=not_allowed`);
      await accountFromGoogle(identity.sub, identity.name);
      startSession(res, identity.sub, origin.startsWith("https:"), identity.email, identity.emailVerified);
      res.set("Cache-Control", "no-store").redirect(`${origin}${login.returnTo}`);
    } catch (error) {
      console.error("Google-inloggning misslyckades:", error);
      res
        .set("Cache-Control", "no-store")
        .redirect(`${origin}/?login_error=exchange`);
    }
  }),
);
app.post("/auth/logout", sameOrigin, (req, res) => {
  endSession(req, res, requestOrigin(req).startsWith("https:"));
  res.json({ ok: true });
});
app.use("/api", asyncRoute(async (req, res, next) => {
  const googleSub = sessionAccount(req);
  const account = googleSub && mayUseAccount(sessionIdentity(req)) ? await accountByGoogle(googleSub) : null;
  if (!account) return res.status(401).set("Cache-Control", "no-store").json({ error: "Logga in igen för att fortsätta." });
  req.account = account;
  if (!account.registeredAt && req.path !== "/account/register")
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
app.post("/api/admin/publish", sameOrigin, systemAdmin, asyncRoute(async (req,res) => {
  const result = await publishCatalog(); imageCatalogCache = null; res.json(result);
}));
app.get(
  "/api/catalog",
  sameOrigin,
  asyncRoute(async (req, res) => {
    const catalog = (await readPublishedCatalog()).catalog;
    const displayFocus = imageDisplay.read();
    res.set("Cache-Control", "no-store");
    res.json({
      recipes: catalog.recipes.map((recipe) => ({
        ...recipe,
        webImageFocus: displayFocus[recipe.id] || null,
      })),
      ingredientOptions: catalog.ingredientOptions,
      prices: readPrices(), priceMeasures: readPriceMeasures(),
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
      const focus = imageDisplay.update(recipe.id, req.body.focus);
      res.set("Cache-Control", "no-store").json({ focus });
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
        async (type) => {
          return (await imageCatalog()).recipes;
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
app.put(
  "/api/recipes/:id",
  sameOrigin,
  systemAdmin,
  asyncRoute(async (req, res) => {
    if (req.params.id !== req.body.id)
      throw Object.assign(new Error("Rätt-ID kan inte ändras."), {
        status: 422,
      });
    const result = await saveRecipe(authClient(), req.params.id, req.body);
    await publishCatalog({ imageRecipeIds:[req.params.id] });
    imageCatalogCache = null;
    res.json(result);
  }),
);
app.get(
  "/api/recipes/:id/image",
  sameOrigin,
  asyncRoute(async (req, res) => {
    const file = await publishedImage(req.params.id);
    if (!file) return res.sendStatus(404);
    const size = ["thumb", "display"].includes(req.query.size)
      ? req.query.size
      : "original";
    const sourceEtag = `"${file.etag}"`;
    res.set({
      "Content-Type": size === "original" ? file.mimeType : "image/webp",
      "Cache-Control": "no-store",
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
      "Cache-Control": "no-store",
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
    await publishCatalog({ imageRecipeIds:[req.params.id] });
    imageCatalogCache = null;
    res.json(recipe);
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
    await publishCatalog({ imageRecipeIds:[recipe.id] });
    imageCatalogCache = null;
    res.json({ imageId, recipe: updated });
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
const dist = path.resolve("dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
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
app.listen(port, "127.0.0.1", () =>
  console.log(`Matrik API på http://127.0.0.1:${port}`),
);
