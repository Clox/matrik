import { publicCardEligible } from "../shared/public-card-choices.js";
import RecipeThumbnail from "./RecipeThumbnail.jsx";
import QuantityAdmin from "./QuantityAdmin.jsx";
import { quantityRoles, roleLabels } from "../shared/practical-quantity.js";
import { setQuantityConfig } from "../shared/quantity-engine.js";
import QualityReview from "./QualityReview.jsx";
import RecipeLibrary from "./RecipeLibrary.jsx";
import { RecipePreferenceSettings } from "./RecipePreferences.jsx";
import { defaultRecipePreferences } from "../shared/recipe-preferences.js";
import PublicNavigation from "./PublicNavigation.jsx";
import DevTools from "./DevTools.jsx";
import IngredientIcon from "./IngredientIcon.jsx";
import { t } from "./language.jsx";
import React, {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { FRONT_STYLES, renderCard, validateCard } from "../shared/cards.js";
import { backCardHtml, backCardMarkdown } from "../shared/card-copy.js";
import { ingredientDisplayName } from "../shared/ingredient-label.js";
import { displayIngredientEntries } from "../shared/ingredient-order.js";
import {
  DEFAULT_PRINT_PROFILE,
  PRINT_PROFILES,
  printProfileErrors,
  resolvePrintProfile,
} from "../shared/print-profile.js";
import { previewPng, printLinesUrl } from "./preview-image.js";
import MealCalendar from "./MealCalendar.jsx";
import { LanguageSelect, languages, initialLanguage, translate, useLanguage } from "./language.jsx";
import { ingredientName, recipeName } from "./catalog-language.js";
import { rankRecipeMatches } from "./catalog-search.js";
import { InstallControl, InstallDialogs, canRecommendInstall, recordInstallVisit, useInstall } from "./install.jsx";
import BackNavigation from "./BackNavigation.jsx";
import { SettingsHeading, SettingsNavCard } from "./SettingsLayout.jsx";
import { readApiResponse } from "./api-response.js";
import CookingRecipe from "./CookingRecipe.jsx";
import IngredientPrices from "./IngredientPrices.jsx";
import { recipeCost, roundedKronor } from "../shared/pricing.js";
import UiIcon from "./UiIcon.jsx";
import QrScanButton from "./QrScanButton.jsx";
import {
  ArrowRight,
  Carrot,
  Check,
  ChevronRight,
  Ellipsis,
  House,
  IceCreamBowl,
  LogOut,
  Pencil,
  Settings as SettingsIcon,
  Shield,
  UserRound,
  Utensils,
  X,
} from "lucide-react";
import { cardRecipeId } from "../shared/meal-plan.js";
import {
  defaultImageFocus,
  displayImageStyle,
  recipeImageUrl,
} from "./recipe-display-image.js";
import { filterRecipes, recipeType } from "../shared/recipe-type.js";
import { currentRecipes, isArchived } from "../shared/recipe-status.js";
import {
  centeredCrop,
  cropLimits,
  effectiveDpi,
  normalizeCrop,
} from "../shared/image-crop.js";
import "./style.css";
import { registerOfflineWorker, warmRecipeImages } from "./offline-cache.js";
import {
  clearOfflineData,
  inspectPendingActionsForLogout,
  inspectLegacyPendingChanges,
  readOfflineData,
  readPendingActions,
  saveOfflineData,
  saveCatalogSnapshot,
  purgeHouseholdOfflineData,
} from "./offline-data.js";
import {
  beginSync,
  clearSyncError,
  retrySync,
  setServerOnline,
  subscribeSync,
} from "./sync-state.js";
import { currentMealPlan, sendMealAction } from "./meal-plan-actions.js";
import { householdContext, mealPlanUrl, localQueueKey, preferredHouseholdKey, setHouseholdContext } from "./household-context.js";
import { cropForProfile, recipeForProfile } from "../shared/image-variants.js";
import HouseholdStart from "./HouseholdStart.jsx";
import InvitationMonitor from "./InvitationMonitor.jsx";
import HouseholdSettings from "./HouseholdSettings.jsx";
import AccountSettings from "./AccountSettings.jsx";
import AuthPanel from "./AuthPanel.jsx";
import HouseholdSwitcher from "./HouseholdSwitcher.jsx";
import { beginGoogleLoginAttempt, clearPendingLoginMethod, completePendingLoginMethodAfterSuccess } from "./login-preferences.js";

const CardScanner = lazy(() => import("./CardScanner.jsx"));
import {
  photoQualityCheck,
  photoQualityRule,
} from "../shared/photo-quality.js";

const DEVELOPMENT_APP_URL = "https://lenovard.tailc13527.ts.net:8444/";

function NavIcon({ name }) {
  if (name === "settings") {
    return (
      <span className="nav-icon" aria-hidden="true">
        <SettingsIcon strokeWidth={2} />
      </span>
    );
  }
  return (
    <span className="nav-icon" aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {name === "calendar" ? (
          <>
            <path d="M8 2v4M16 2v4M3 10h18" />
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01" />
          </>
        ) : name === "cart" ? (
          <>
            <circle cx="8" cy="21" r="1" />
            <circle cx="19" cy="21" r="1" />
            <path d="M2 2h2l2.4 11.4a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6L21.5 6H5" />
          </>
        ) : (
          <>
            <path d="M4 3v7a3 3 0 0 0 6 0V3M7 3v19M20 22V3a4 4 0 0 0-4 4v7h4" />
          </>
        )}
      </svg>
    </span>
  );
}

async function json(url, options = {}) {
  const cacheKey = !options.method || options.method === "GET" ? url : null;
  const finish = ["POST", "PUT", "PATCH", "DELETE"].includes(
    String(options.method || "GET").toUpperCase(),
  )
    ? beginSync()
    : null;
  try {
    const response = await fetch(url, {
      ...options,
      signal:
        options.signal || (cacheKey ? AbortSignal.timeout(4500) : undefined),
    });
    const data = await readApiResponse(response, url, t);
    if (cacheKey) await saveOfflineData(cacheKey, data);
    else if (url.includes("/meal-plan?") && options.method === "POST")
      await saveOfflineData(url, data);
    finish?.();
    return data;
  } catch (failure) {
    finish?.(failure);
    if (failure.status === 401)
      window.dispatchEvent(new Event("matrik:auth-required"));
    if (cacheKey && ![401, 403].includes(failure.status)) {
      const cached = await readOfflineData(cacheKey);
      if (cached) return cached;
    }
    throw failure;
  }
}
function fileName(response) {
  return (
    response.headers
      .get("content-disposition")
      ?.match(/filename="([^"]+)"/)?.[1] || "matrik-export"
  );
}
async function download(url, recipe, csrf, frontStyle, printProfile) {
  const { imageDataUrl, ...payload } = recipe;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-matrik-csrf": csrf },
    body: JSON.stringify({ ...payload, frontStyle, printProfile }),
  });
  if (!response.ok)
    throw new Error(
      (await response.json().catch(() => ({}))).error ||
        "Exporten misslyckades.",
    );
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await response.blob());
  link.download = fileName(response);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
function toDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
function loadedImageDataUrl(image) {
  if (!image?.complete || !image.naturalWidth) return null;
  try {
    if (image.src.startsWith("data:")) return image.src;
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext("2d").drawImage(image, 0, 0);
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}
async function variantDataUrl(recipeId, variantId, thumbnail) {
  const loaded = loadedImageDataUrl(thumbnail);
  if (loaded) return loaded;
  const response = await fetch(
    `/api/recipes/${encodeURIComponent(recipeId)}/images/${encodeURIComponent(variantId)}`,
  );
  if (!response.ok) throw new Error(t("Bilden kunde inte läsas. Försök igen."));
  return toDataUrl(await response.blob());
}
function recipeImageKey(recipe) {
  return `${recipe.id}:${recipe.imageId || recipe.selectedImageVariantId || ""}`;
}
function withImageState(
  current,
  updated,
  imageDataUrl = current.imageDataUrl,
  loadedVariantId = current.loadedImageVariantId,
) {
  return {
    ...current,
    imageId: updated.imageId,
    imageVariants: updated.imageVariants,
    selectedImageVariantId: updated.selectedImageVariantId,
    selectedImageVariantIdTarot: updated.selectedImageVariantIdTarot,
    imageCrop: updated.imageCrop,
    imageCropTarot: updated.imageCropTarot,
    imageWidth: updated.imageWidth,
    imageHeight: updated.imageHeight,
    revision: updated.revision,
    imageDataUrl,
    loadedImageVariantId: imageDataUrl ? loadedVariantId : null,
  };
}
function useCardImageUrls(cards) {
  const urls = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(cards).map(([side, svg]) => [
          side,
          URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })),
        ]),
      ),
    [cards],
  );
  useEffect(() => {
    return () => Object.values(urls).forEach(URL.revokeObjectURL);
  }, [urls]);
  return urls;
}
function CardPreviewImage({
  src,
  alt,
  profile,
  showBleed,
  showPrintLines,
  enlarged = false,
  loading = false,
  saving = false,
}) {
  const bleed = profile.bleedMm;
  const imageStyle = showBleed
    ? undefined
    : {
        width: `${(profile.widthMm / profile.trimWidthMm) * 100}%`,
        height: `${(profile.heightMm / profile.trimHeightMm) * 100}%`,
        left: `${(-bleed / profile.trimWidthMm) * 100}%`,
        top: `${(-bleed / profile.trimHeightMm) * 100}%`,
      };
  const surfaceStyle = showBleed
    ? undefined
    : {
        inset: `${(bleed / profile.heightMm) * 100}% ${(bleed / profile.widthMm) * 100}%`,
      };
  return (
    <span
      className={`card-preview-frame${enlarged ? " card-dialog-image" : ""}`}
      style={{ aspectRatio: `${profile.widthPx} / ${profile.heightPx}` }}
    >
      <span className="card-preview-surface" style={surfaceStyle}>
        <img
          src={src}
          alt={loading ? "" : alt}
          aria-hidden={loading}
          style={imageStyle}
        />
        {showPrintLines && (
          <img
            className="print-lines-overlay"
            src={printLinesUrl(profile, showBleed)}
            alt=""
            aria-hidden="true"
          />
        )}
        {loading && (
          <span className="card-image-loading" role="status">
            <span className="card-image-spinner" aria-hidden="true" />{t("Byter bild…")}</span>
        )}
        {saving && (
          <span className="card-image-saving" role="status">{t("Sparar bildval…")}</span>
        )}
      </span>
    </span>
  );
}
function Preview({
  recipe,
  frontStyle,
  printProfile,
  imageLoading = false,
  imageSaving = false,
}) {
  const [showCardGraphics, setShowCardGraphics] = useState(true);
  const profile = useMemo(
    () => resolvePrintProfile(printProfile),
    [printProfile],
  );
  const issues = useMemo(
    () => validateCard(recipe, printProfile),
    [recipe, printProfile],
  );
  const cards = useMemo(
    () => ({
      front: renderCard(recipe, "front", {
        frontStyle,
        printProfile,
        showCardGraphics,
      }),
      back: renderCard(recipe, "back", { printProfile }),
    }),
    [recipe, frontStyle, printProfile, showCardGraphics],
  );
  const cardUrls = useCardImageUrls(cards);
  const [expandedSide, setExpandedSide] = useState(null);
  const [copyMessage, setCopyMessage] = useState("");
  const [showBleed, setShowBleed] = useState(false);
  const [showPrintLines, setShowPrintLines] = useState(false);
  const saveCard = async () => {
    try {
      const url = URL.createObjectURL(
        await previewPng(
          cardUrls[expandedSide],
          profile,
          showBleed,
          showPrintLines,
        ),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `${recipe.id}-${expandedSide}-preview.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setCopyMessage("PNG-bilden har sparats.");
    } catch (error) {
      setCopyMessage(`Kunde inte spara bilden: ${error.message}`);
    }
  };
  const copyCard = async () => {
    if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
      setCopyMessage(
        t("Bildkopiering stöds inte i den här webbläsaren. Använd PNG-knappen under Tryckfiler."),
      );
      return;
    }
    try {
      const png = previewPng(
        cardUrls[expandedSide],
        profile,
        showBleed,
        showPrintLines,
      );
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": png }),
      ]);
      setCopyMessage("Kortbilden har kopierats som PNG.");
    } catch (error) {
      setCopyMessage(`Kunde inte kopiera bilden: ${error.message}`);
    }
  };
  const copyBackText = async () => {
    if (!navigator.clipboard?.write && !navigator.clipboard?.writeText) {
      setCopyMessage(t("Textkopiering stöds inte i den här webbläsaren."));
      return;
    }
    try {
      const markdown = backCardMarkdown(recipe);
      if (navigator.clipboard.write && typeof ClipboardItem !== "undefined") {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/html": new Blob([backCardHtml(recipe)], {
              type: "text/html",
            }),
            "text/plain": new Blob([markdown], { type: "text/plain" }),
          }),
        ]);
        setCopyMessage(
          "Baksidans text och tabell har kopierats med formatering.",
        );
      } else {
        await navigator.clipboard.writeText(markdown);
        setCopyMessage(
          t("Formaterad kopiering stöds inte här. Markdown har kopierats."),
        );
      }
    } catch (error) {
      setCopyMessage(`Kunde inte kopiera texten: ${error.message}`);
    }
  };
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const openSide = (side) => {
    window.history.pushState({ ...window.history.state, matrikCardOverlay: true }, "", window.location.href);
    setExpandedSide(side);
  };
  const closeSide = () => {
    if (window.history.state?.matrikCardOverlay) window.history.back();
    else setExpandedSide(null);
  };
  useEffect(() => {
    if (!expandedSide) return;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") closeSide();
    };
    const back = () => setExpandedSide(null);
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("popstate", back);
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("popstate", back);
      previousFocus?.focus?.();
    };
  }, [Boolean(expandedSide)]);
  const dialogKeyDown = (event) => {
    if (event.key !== "Tab") return;
    const buttons = [...dialogRef.current.querySelectorAll("button")];
    const first = buttons[0];
    const last = buttons.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };
  return (
    <div className="preview-panel">
      <div className="preview-heading">
        <div>
          <p className="eyebrow">{t("Live-preview")}</p>
          <h2>{t("Kortet som det trycks")}</h2>
        </div>
        <div className="preview-controls">
          <span className="format">
            {profile.trimWidthMm} × {profile.trimHeightMm} {t("mm +")}{" "}
            {profile.bleedMm}{t("mm utfall")}</span>
          <label className="trim-toggle">
            <input
              type="checkbox"
              checked={showBleed}
              onChange={(event) => setShowBleed(event.target.checked)}
            />{t("Visa bleed")}</label>
          <label className="trim-toggle">
            <input
              type="checkbox"
              checked={showPrintLines}
              onChange={(event) => setShowPrintLines(event.target.checked)}
            />{t("Visa trycklinjer")}</label>
          <label className="trim-toggle">
            <input
              type="checkbox"
              checked={showCardGraphics}
              onChange={(event) => setShowCardGraphics(event.target.checked)}
            />{t("Visa kortgrafik")}</label>
          <span
            className="print-zone-key"
            style={{ visibility: showPrintLines ? "visible" : "hidden" }}
            aria-hidden={!showPrintLines}
          >{t("Streck: trim · Prickar: safe area")}</span>
        </div>
      </div>
      <div className="cards">
        <div>
          <button
            type="button"
            className="card-trigger"
            aria-label={t("Visa framsidan större")}
            onClick={() => openSide("front")}
          >
            <CardPreviewImage
              src={cardUrls.front}
              alt={t("Kortets framsida")}
              profile={profile}
              showBleed={showBleed}
              showPrintLines={showPrintLines}
              loading={imageLoading}
              saving={imageSaving}
            />
          </button>
          <p>{t("Framsida")}</p>
        </div>
        <div>
          <button
            type="button"
            className="card-trigger"
            aria-label={t("Visa baksidan större")}
            onClick={() => openSide("back")}
          >
            <CardPreviewImage
              src={cardUrls.back}
              alt={t("Kortets baksida")}
              profile={profile}
              showBleed={showBleed}
              showPrintLines={showPrintLines}
            />
          </button>
          <p>{t("Baksida · 4 / 6 / 8 portioner")}</p>
        </div>
      </div>
      {expandedSide &&
        createPortal(
          <div
            className="card-overlay"
            onClick={(event) => {
              if (event.target === event.currentTarget) closeSide();
            }}
          >
            <div
              className="card-dialog"
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="card-dialog-title"
              onKeyDown={dialogKeyDown}
            >
              <div className="card-dialog-header">
                <div>
                  <p className="eyebrow">{t("Live-preview ·")} {recipe.id}</p>
                  <h2 id="card-dialog-title">
                    {expandedSide === "front" ? "Framsida" : "Baksida"}
                  </h2>
                </div>
                <button
                  type="button"
                  className="card-dialog-close"
                  ref={closeRef}
                  aria-label={t("Stäng förstoringen")}
                  onClick={closeSide}
                >
                  <UiIcon name="close" />
                </button>
              </div>
              <div className="card-dialog-switch" aria-label={t("Välj kortsida")}>
                <button
                  type="button"
                  className={expandedSide === "front" ? "selected" : ""}
                  aria-pressed={expandedSide === "front"}
                  onClick={() => {
                    setExpandedSide("front");
                    setCopyMessage("");
                  }}
                >{t("Framsida")}</button>
                <button
                  type="button"
                  className={expandedSide === "back" ? "selected" : ""}
                  aria-pressed={expandedSide === "back"}
                  onClick={() => {
                    setExpandedSide("back");
                    setCopyMessage("");
                  }}
                >{t("Baksida")}</button>
              </div>
              <label className="trim-toggle">
                <input
                  type="checkbox"
                  checked={showBleed}
                  onChange={(event) => setShowBleed(event.target.checked)}
                />{t("Visa bleed")}</label>
              <label className="trim-toggle">
                <input
                  type="checkbox"
                  checked={showPrintLines}
                  onChange={(event) => setShowPrintLines(event.target.checked)}
                />{t("Visa trycklinjer")}</label>
              <label className="trim-toggle">
                <input
                  type="checkbox"
                  checked={showCardGraphics}
                  onChange={(event) =>
                    setShowCardGraphics(event.target.checked)
                  }
                />{t("Visa kortgrafik")}</label>
              <span
                className="print-zone-key"
                style={{ visibility: showPrintLines ? "visible" : "hidden" }}
                aria-hidden={!showPrintLines}
              >{t("Streck: trim · Prickar: safe area")}</span>
              <CardPreviewImage
                src={cardUrls[expandedSide]}
                alt={`Kortets ${expandedSide === "front" ? "framsida" : "baksida"}`}
                profile={profile}
                showBleed={showBleed}
                showPrintLines={showPrintLines}
                enlarged
                loading={imageLoading && expandedSide === "front"}
                saving={imageSaving && expandedSide === "front"}
              />
              <div className="card-image-actions">
                <button
                  type="button"
                  onClick={saveCard}
                  disabled={imageLoading || imageSaving}
                >{t("Spara bild som PNG")}</button>
                <button
                  type="button"
                  onClick={copyCard}
                  disabled={imageLoading || imageSaving}
                >{t("Kopiera bild som PNG")}</button>
                {expandedSide === "back" && (
                  <button type="button" onClick={copyBackText}>{t("Kopiera formaterad text")}</button>
                )}
              </div>
              <p className="print-zone-key">{t("Preview-PNG följer valen ovan. Tryckfiler innehåller alltid bleed men inga trycklinjer.")}</p>
              {copyMessage && (
                <p className="card-copy-message" role="status">
                  {copyMessage}
                </p>
              )}
            </div>
          </div>,
          document.body,
        )}
      <div className="validation">
        <strong>{t("Layoutkontroll")}</strong>
        {issues.length ? (
          issues.map((issue, i) => (
            <p key={i} className={issue.level}>
              {issue.level === "error" ? "●" : "◐"} {issue.message}
            </p>
          ))
        ) : (
          <p className="ok">{t("● Kortet ryms i mallen.")}</p>
        )}
      </div>
    </div>
  );
}
function ImageVariants({
  recipe,
  profile,
  onSelect,
  onUpload,
  onCropChange,
  onCropCommit,
  busy,
  pendingVariantId,
  feedback,
}) {
  const variants = recipe.imageVariants || [];
  const current =
    variants.find((v) => v.id === recipe.selectedImageVariantId) || variants[0];
  const displayedSelection = pendingVariantId || current?.id;
  const tarot = profile.id === "mpc-tarot";
  const [largeImage, setLargeImage] = useState(null);
  const imageRef = useRef(null);
  const dragRef = useRef(null);
  const width = Number(current?.width || recipe.imageWidth);
  const height = Number(current?.height || recipe.imageHeight);
  const quality = photoQualityRule(recipe, profile, width, height);
  const variantPpi = (variant) =>
    effectiveDpi(
      cropForProfile(variant, profile) ||
        centeredCrop(variant.width, variant.height, profile),
      variant.width,
      variant.height,
      profile,
    );
  const limits =
    width && height ? cropLimits(width, height, quality.profile) : null;
  const crop =
    recipe.imageCrop ||
    (width && height ? centeredCrop(width, height, quality.profile) : null);
  const dpi =
    crop && width && height
      ? Math.floor(effectiveDpi(crop, width, height, quality.profile))
      : 0;
  const update = (next, commit = false) => {
    if (!limits?.possible) return;
    const safe = normalizeCrop(next, width, height, quality.profile);
    onCropChange(safe);
    if (commit) onCropCommit(safe);
  };
  const startDrag = (event) => {
    if (!crop || !limits?.possible) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { x: event.clientX, y: event.clientY, crop };
  };
  const drag = (event) => {
    if (!dragRef.current || !imageRef.current) return;
    const rect = imageRef.current.getBoundingClientRect();
    update({
      ...dragRef.current.crop,
      x:
        dragRef.current.crop.x +
        (event.clientX - dragRef.current.x) / rect.width,
      y:
        dragRef.current.crop.y +
        (event.clientY - dragRef.current.y) / rect.height,
    });
  };
  const stopDrag = () => {
    if (dragRef.current) {
      dragRef.current = null;
      if (recipe.imageCrop) onCropCommit(recipe.imageCrop);
    }
  };
  const zoom = (factor, commit = false) => {
    if (!crop) return;
    const nextHeight = crop.height * factor;
    const nextWidth = (nextHeight * limits.ratio * height) / width;
    update(
      {
        x: crop.x + (crop.width - nextWidth) / 2,
        y: crop.y + (crop.height - nextHeight) / 2,
        width: nextWidth,
        height: nextHeight,
      },
      commit,
    );
  };
  const nudge = (event) => {
    const delta = event.shiftKey ? 0.01 : 0.002;
    const move = {
      ArrowLeft: [-delta, 0],
      ArrowRight: [delta, 0],
      ArrowUp: [0, -delta],
      ArrowDown: [0, delta],
    }[event.key];
    if (!move || !crop) return;
    event.preventDefault();
    update({ ...crop, x: crop.x + move[0], y: crop.y + move[1] }, true);
  };
  return (
    <>
      <section className="paper image-variants-panel">
        <div className="section-head">
          <div>
            <p className="eyebrow">{t("Fotografier")}</p>
            <h3>{t("Bildvarianter ·")} {tarot ? "Tarot" : "Poker"}</h3>
          </div>
          <span>{variants.length} {t("st")}</span>
        </div>
        <div className="image-variant-grid">
          {variants.map((variant) => {
            const knownSize = variant.width > 0 && variant.height > 0;
            const ppi = knownSize ? variantPpi(variant) : 0;
            const selectable =
              !knownSize ||
              photoQualityCheck(
                recipe,
                profile,
                variant.width,
                variant.height,
                cropForProfile(variant, profile),
              ).possible;
            return (
              <div
                className={`image-variant${variant.id === displayedSelection ? " selected" : ""}${variant.id === pendingVariantId ? " pending" : ""}`}
                key={variant.id}
              >
                <button
                  type="button"
                  onClick={(event) =>
                    onSelect(variant, event.currentTarget.querySelector("img"))
                  }
                  disabled={busy || !selectable}
                  aria-label={`Välj bild ${variant.id}`}
                  aria-pressed={variant.id === displayedSelection}
                >
                  <img
                    src={`/api/recipes/${encodeURIComponent(recipe.id)}/images/${encodeURIComponent(variant.id)}`}
                    alt={variant.description || `Bild ${variant.id}`}
                    loading="lazy"
                  />
                  <strong>{variant.description || `Bild ${variant.id}`}</strong>
                  <small>
                    {variant.width && variant.height
                      ? `${variant.width} × ${variant.height} px`
                      : t("Originalmått läses in")}
                  </small>
                  {knownSize && (
                    <small>
                      {Math.floor(ppi)}{t("foto-ppi")}{!selectable
                        ? ` · Kan inte väljas för ${tarot ? "tarot" : "poker"} (minst ${profile.minPhotoPpi} krävs)`
                        : ""}
                      {variant.selected ? " · Poker vald" : ""}
                      {variant.selectedTarot ? " · Tarot vald" : ""}
                    </small>
                  )}
                </button>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setLargeImage(variant)}
                >{t("Visa större")}</button>
              </div>
            );
          })}
        </div>
        {tarot && !recipe.selectedImageVariantIdTarot && (
          <p>{t("Tarot använder pokerbilden tills du väljer en egen tarotbild.")}</p>
        )}
        <p className="image-variant-feedback" role="status" aria-live="polite">
          {feedback || "\u00a0"}
        </p>
        <label className="field">
          <span>{t("Lägg till en ny bildvariant")}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={(event) => {
              onUpload(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
        {largeImage &&
          createPortal(
            <div className="card-overlay" onClick={() => setLargeImage(null)}>
              <div
                className="image-large-dialog"
                role="dialog"
                aria-modal="true"
                onClick={(event) => event.stopPropagation()}
              >
                <button type="button" onClick={() => setLargeImage(null)}>{t("Stäng")}</button>
                <img
                  src={`/api/recipes/${encodeURIComponent(recipe.id)}/images/${encodeURIComponent(largeImage.id)}`}
                  alt={largeImage.description || "Originalbild"}
                />
                <p>
                  {largeImage.width} × {largeImage.height}{t("px")}</p>
              </div>
            </div>,
            document.body,
          )}
      </section>
      <section className="paper crop-panel">
        <p className="eyebrow">{t("Bildutsnitt")}</p>
        <h3>{t("Beskärning för kortet")}</h3>
        {pendingVariantId ? (
          <p>{t("Byter bild… Beskärningen visas när bildvalet har sparats.")}</p>
        ) : !current ? (
          <p>{t("Lägg till en bild för att justera utsnittet.")}</p>
        ) : !limits ? (
          <p className="notice">{t("Bildens originalmått saknas i registret. Beskärning kan användas när måtten har lästs in.")}</p>
        ) : !limits.possible ? (
          <p className="notice">{t("Originalbilden är för liten för vald tryckprofil. Välj en bild med högre upplösning.")}</p>
        ) : (
          <>
            <p>{t("Hela originalet visas. Dra den heldragna ramen. Den inre ramen är kortet efter bleed.")}</p>
            <div className="crop-original" ref={imageRef}>
              <img
                src={
                  recipe.imageDataUrl ||
                  `/api/recipes/${encodeURIComponent(recipe.id)}/images/${encodeURIComponent(current.id)}`
                }
                alt={t("Hela originalbilden")}
                draggable="false"
              />
              {crop && (
                <div
                  className="crop-frame"
                  tabIndex="0"
                  role="slider"
                  aria-label={t("Flytta bildutsnitt")}
                  aria-valuetext={t("Använd piltangenterna")}
                  onPointerDown={startDrag}
                  onPointerMove={drag}
                  onPointerUp={stopDrag}
                  onPointerCancel={stopDrag}
                  onKeyDown={nudge}
                  style={{
                    left: `${crop.x * 100}%`,
                    top: `${crop.y * 100}%`,
                    width: `${crop.width * 100}%`,
                    height: `${crop.height * 100}%`,
                  }}
                >
                  <div
                    className="crop-trim"
                    style={{
                      inset: `${(profile.bleedMm / profile.heightMm) * 100}% ${(profile.bleedMm / profile.widthMm) * 100}%`,
                    }}
                  />
                </div>
              )}
            </div>
            <div className="crop-actions">
              <button type="button" onClick={() => zoom(1.08, true)}>{t("− Zoom")}</button>
              <button type="button" onClick={() => zoom(1 / 1.08, true)}>{t("+ Zoom")}</button>
              <button
                type="button"
                onClick={() =>
                  update(centeredCrop(width, height, profile), true)
                }
              >{t("Centrera")}</button>
              <button
                type="button"
                onClick={() => {
                  onCropChange(null);
                  onCropCommit(null);
                }}
              >{t("Återställ")}</button>
            </div>
            <label className="field">
              <span>{t("Zoom")}</span>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={
                  limits.maxHeight === limits.minHeight
                    ? 0
                    : Math.round(
                        ((limits.maxHeight - crop.height * height) /
                          (limits.maxHeight - limits.minHeight)) *
                          100,
                      )
                }
                onChange={(event) => {
                  const nextHeight =
                    limits.maxHeight -
                    (Number(event.target.value) / 100) *
                      (limits.maxHeight - limits.minHeight);
                  const nextWidth = (nextHeight * limits.ratio) / width;
                  update({
                    x: crop.x + (crop.width - nextWidth) / 2,
                    y: crop.y + (crop.height - nextHeight / height) / 2,
                    width: nextWidth,
                    height: nextHeight / height,
                  });
                }}
                onPointerUp={() => onCropCommit(recipe.imageCrop)}
                onKeyUp={() => onCropCommit(recipe.imageCrop)}
              />
            </label>
            <p className="crop-dpi">{t("Effektiv fotoupplösning:")}{dpi} {t("ppi (minst")} {quality.minimumPpi}{" "}{t("ppi) · original")}{width} × {height}{t("px")}</p>
          </>
        )}
      </section>
    </>
  );
}
function WebImageFocus({ recipe, onSave }) {
  const [focus, setFocus] = useState(recipe.webImageFocus || defaultImageFocus);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    setFocus(recipe.webImageFocus || defaultImageFocus);
  }, [recipe.id, recipe.webImageFocus]);
  const change = (key, value) => {
    setFocus((current) => ({ ...current, [key]: Number(value) }));
    setFeedback("");
  };
  const save = async () => {
    setBusy(true);
    setFeedback("");
    try {
      await onSave(focus);
      setFeedback(t("Bildfokus sparat för kalender, dagvy och recept."));
    } catch (error) {
      setFeedback(`Kunde inte spara bildfokus: ${error.message}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="paper web-image-focus">
      <p className="eyebrow">{t("Bilder i Matrik")}</p>
      <h3>{t("Gemensamt bildfokus")}</h3>
      <p>{t("Samma fokus och zoom används i kalendern, dagvyn och receptets banner. Tryckkortens beskärning styrs separat ovan.")}</p>
      <div className="web-focus-previews">
        {[
          ["Kalender", "calendar"],
          ["Dagvy och recept", "day"],
        ].map(([label, kind]) => (
          <div key={kind}>
            <span>{t(label)}</span>
            <div className={`web-focus-preview is-${kind}`}>
              <img
                src={recipeImageUrl(recipe, "thumb")}
                alt=""
                style={displayImageStyle(focus)}
              />
            </div>
          </div>
        ))}
      </div>
      <div className="web-focus-controls">
        <label>{t("Fokus vågrätt ·")}{focus.x}%
          <input
            type="range"
            min="0"
            max="100"
            value={focus.x}
            onChange={(event) => change("x", event.target.value)}
          />
        </label>
        <label>{t("Fokus lodrätt ·")}{focus.y}%
          <input
            type="range"
            min="0"
            max="100"
            value={focus.y}
            onChange={(event) => change("y", event.target.value)}
          />
        </label>
        <label>{t("Zoom ·")}{Math.round(focus.zoom * 100)}%
          <input
            type="range"
            min="1"
            max="2.5"
            step="0.05"
            value={focus.zoom}
            onChange={(event) => change("zoom", event.target.value)}
          />
        </label>
      </div>
      <div className="meal-actions">
        <button
          type="button"
          className="primary"
          disabled={
            busy ||
            JSON.stringify(focus) ===
              JSON.stringify(recipe.webImageFocus || defaultImageFocus)
          }
          onClick={save}
        >
          {busy ? t("Sparar…") : t("Spara bildfokus")}
        </button>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => setFocus(defaultImageFocus)}
        >{t("Återställ fokus")}</button>
      </div>
      {feedback && (
        <p role={feedback.startsWith("Kunde") ? "alert" : "status"}>
          {feedback}
        </p>
      )}
    </section>
  );
}
function Settings({
  frontStyle,
  onFrontStyleChange,
  printProfile,
  onPrintProfileChange,
  recipe,
  onBack,
  backLabel,
  csrf,
  settingsSection,
  mode = "household",
  onAdmin,
  onHousehold,
  onAccount,
  language,
  onLanguageChange,
  recipePreferences, onRecipePreferencesChange,
  installState,
}) {
  const [loadedImage, setLoadedImage] = useState(null);
  const [mealPlan, setMealPlan] = useState(null);
  const [servingsDraft, setServingsDraft] = useState(4);
  const [servingsBusy, setServingsBusy] = useState(false);
  const [servingsError, setServingsError] = useState("");
  const [servingsSaved, setServingsSaved] = useState(false);
  const [personName, setPersonName] = useState("");
  const [personNames, setPersonNames] = useState({});
  const [editingPerson, setEditingPerson] = useState(null);
  const [personBusy, setPersonBusy] = useState(false);
  const [personError, setPersonError] = useState("");
  const cancelPersonEdit = () => {
    setPersonNames((current) => ({ ...current, [editingPerson]: undefined }));
    setEditingPerson(null);
  };
  useEffect(() => {
    let active = true;
    const onPlanChanged = (event) => {
      if (!active) return;
      setMealPlan(event.detail);
      setServingsDraft(event.detail.settings?.servings || 4);
    };
    window.addEventListener("matrik:plan-changed", onPlanChanged);
    if (currentMealPlan()) onPlanChanged({ detail: currentMealPlan() });
    json(mealPlanUrl())
      .then((plan) => {
        if (!active) return;
        onPlanChanged({ detail: currentMealPlan() || plan });
        setServingsError("");
      })
      .catch((error) => {
        if (active) setServingsError(error.message);
      });
    return () => {
      active = false;
      window.removeEventListener("matrik:plan-changed", onPlanChanged);
    };
  }, []);
  useEffect(() => {
    if (settingsSection === "standardportioner") {
      requestAnimationFrame(() =>
        document
          .getElementById("standardportioner")
          ?.scrollIntoView({ block: "start" }),
      );
    }
  }, [settingsSection]);
  const saveServings = async (event) => {
    event.preventDefault();
    const servings = Number(servingsDraft);
    if (
      !mealPlan ||
      !Number.isInteger(servings) ||
      servings < 1 ||
      servings > 100
    )
      return;
    setServingsBusy(true);
    setServingsError("");
    setServingsSaved(false);
    try {
      const saved = await sendMealAction({ type: "settings", servings });
      if (!saved)
        throw new Error(
          t("Inställningen kunde inte sparas lokalt. Kontrollera synkroniseringsstatus."),
        );
      setMealPlan(saved);
      setServingsDraft(saved.settings.servings);
      setServingsSaved(true);
    } catch (error) {
      setServingsError(error.message);
    } finally {
      setServingsBusy(false);
    }
  };
  const savePerson = async (action) => {
    setPersonBusy(true);
    setPersonError("");
    try {
      const saved = await sendMealAction({ type: "person", ...action });
      if (!saved) throw new Error(t("Ändringen kunde inte sparas lokalt."));
      setMealPlan(saved);
      if (action.operation === "add") setPersonName("");
      if (action.operation === "rename")
        setPersonNames((current) => ({ ...current, [action.id]: undefined }));
      if (action.operation === "rename") setEditingPerson(null);
    } catch (error) {
      setPersonError(error.message);
    } finally {
      setPersonBusy(false);
    }
  };
  const activeProfile = resolvePrintProfile(printProfile);
  const [profileDraft, setProfileDraft] = useState(printProfile);
  const [profileError, setProfileError] = useState("");
  useEffect(() => setProfileDraft(printProfile), [printProfile]);
  const setProfileField = (key, value) => {
    setProfileError("");
    setProfileDraft((current) => ({
      ...current,
      id: "custom",
      name:
        key === "name"
          ? value
          : PRINT_PROFILES.some((item) => item.id === current.id)
            ? "Egen profil"
            : current.name,
      [key]: value,
    }));
  };
  const applyProfile = () => {
    const errors = printProfileErrors(profileDraft);
    if (errors.length) {
      setProfileError(errors.join(" "));
      return;
    }
    onPrintProfileChange({
      id: profileDraft.id,
      name: String(profileDraft.name).trim(),
      trimWidthMm: Number(profileDraft.trimWidthMm),
      trimHeightMm: Number(profileDraft.trimHeightMm),
      bleedMm: Number(profileDraft.bleedMm),
      safeMm: Number(profileDraft.safeMm),
      dpi: Number(profileDraft.dpi),
      minPhotoPpi: Number(profileDraft.minPhotoPpi ?? 300),
      exportWidthPx: Number(profileDraft.exportWidthPx),
      exportHeightPx: Number(profileDraft.exportHeightPx),
    });
    setProfileError("");
  };
  const formatRecipe = recipeForProfile(recipe, printProfile);
  const recipeId = recipe?.id;
  const variantId = formatRecipe?.selectedImageVariantId;
  const hasImage = Boolean(formatRecipe?.imageDataUrl);
  useEffect(() => {
    if (!recipeId || !variantId || hasImage) return;
    let active = true;
    fetch(
      `/api/recipes/${encodeURIComponent(recipeId)}/images/${encodeURIComponent(variantId)}`,
    )
      .then((response) => (response.ok ? response.blob() : null))
      .then((blob) => blob && toDataUrl(blob))
      .then((dataUrl) => {
        if (active && dataUrl) setLoadedImage({ recipeId, variantId, dataUrl });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [recipeId, variantId, hasImage]);
  const cardRecipe =
    formatRecipe &&
    !hasImage &&
    loadedImage?.recipeId === recipeId &&
    loadedImage.variantId === variantId
      ? { ...formatRecipe, imageDataUrl: loadedImage.dataUrl }
      : formatRecipe;
  const fronts = useMemo(
    () =>
      cardRecipe
        ? Object.fromEntries(
            FRONT_STYLES.map((style) => [
              style.id,
              renderCard(recipeForProfile(cardRecipe, printProfile), "front", {
                frontStyle: style.id,
                printProfile,
              }),
            ]),
          )
        : {},
    [cardRecipe, printProfile],
  );
  return (
    <div className="settings-view">
      <SettingsHeading title={mode === "admin" ? t("Kortdesign och tryck") : t("Inställningar")} back={t(backLabel)} onBack={onBack} />
      {mode === "household" && <RecipePreferenceSettings preferences={recipePreferences} onChange={onRecipePreferencesChange} language={language} onLanguageChange={onLanguageChange} />}
      {mode === "household" && (
        <SettingsNavCard icon={UserRound} title={t("Mitt konto")} description={t("Visningsnamn och personliga inställningar.")} onClick={onAccount} />
      )}
      {mode === "household" && (
        <SettingsNavCard icon={House} title={t("Hushåll")} description={t("Hantera personer, medlemmar och hushåll.")} onClick={onHousehold} />
      )}
      {mode === "household" && onAdmin && (
        <SettingsNavCard icon={Shield} title={t("Administration")} description={t("Hantera Matriks innehåll och systeminställningar.")} onClick={onAdmin} />
      )}
      {mode === "household" && !installState.installed && <div><InstallControl install={installState.install} language={language} subtle /></div>}
      {mode === "admin" && (
        <section
          className="paper settings-card"
          aria-labelledby="front-style-heading"
        >
          <p className="eyebrow">{t("Kortdesign")}</p>
          <h2 id="front-style-heading">{t("Framsidans utseende")}</h2>
          <p>{t("Gäller alla recept och används både i förhandsvisningen och i PNG- och PDF-exporten. Valet sparas i den här webbläsaren.")}</p>
          <div
            className="front-compare-options"
            role="group"
            aria-label={t("Välj framsidesvariant")}
          >
            {FRONT_STYLES.map((style) => (
              <button
                type="button"
                className={`front-compare-option ${frontStyle === style.id ? "selected" : ""}`}
                key={style.id}
                aria-pressed={frontStyle === style.id}
                onClick={() => onFrontStyleChange(style.id)}
              >
                {fronts[style.id] && (
                  <span
                    className="front-compare-thumb"
                    style={{
                      aspectRatio: `${activeProfile.widthPx} / ${activeProfile.heightPx}`,
                    }}
                    dangerouslySetInnerHTML={{ __html: fronts[style.id] }}
                  />
                )}
                <strong>{style.label}</strong>
                <small>{style.description}</small>
              </button>
            ))}
          </div>
        </section>
      )}
      {mode === "admin" && (
        <section
          className="paper settings-card"
          aria-labelledby="print-profile-heading"
        >
          <p className="eyebrow">{t("Tryck")}</p>
          <h2 id="print-profile-heading">{t("Tryckprofil")}</h2>
          <p>{t("Profilen gäller alla kort och används i förhandsvisning, sparade bilder, PNG och PDF. Ändrade standardmått sparas som Egen profil i den här webbläsaren.")}</p>
          <div className="profile-fields">
            <label>{t("Profil")}<select
                value={
                  PRINT_PROFILES.some((item) => item.id === profileDraft.id)
                    ? profileDraft.id
                    : "custom"
                }
                onChange={(event) => {
                  setProfileError("");
                  setProfileDraft(
                    PRINT_PROFILES.some(
                      (item) => item.id === event.target.value,
                    )
                      ? {
                          ...PRINT_PROFILES.find(
                            (item) => item.id === event.target.value,
                          ),
                        }
                      : { ...profileDraft, id: "custom", name: "Egen profil" },
                  );
                }}
              >
                {PRINT_PROFILES.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name}
                  </option>
                ))}
                <option value="custom">{t("Egen profil")}</option>
              </select>
            </label>
            <label>{t("Profilnamn")}<input
                value={profileDraft.name}
                onChange={(event) =>
                  setProfileField("name", event.target.value)
                }
              />
            </label>
            {[
              ["trimWidthMm", "Trim width (mm)", "0.001"],
              ["trimHeightMm", "Trim height (mm)", "0.001"],
              ["bleedMm", "Bleed per sida (mm)", "0.001"],
              ["safeMm", t("Safe area innanför trim (mm)"), "0.001"],
              ["dpi", t("Exportupplösning (ppi)"), "1"],
              ["minPhotoPpi", t("Minsta effektiva fotoupplösning (ppi)"), "1"],
              ["exportWidthPx", "Export width (px)", "1"],
              ["exportHeightPx", "Export height (px)", "1"],
            ].map(([key, label, step]) => (
              <label key={key}>
                {label}
                <input
                  type="number"
                  step={step}
                  value={
                    profileDraft[key] ?? (key === "minPhotoPpi" ? 300 : "")
                  }
                  onChange={(event) => setProfileField(key, event.target.value)}
                />
              </label>
            ))}
          </div>
          <p className="profile-note">{t("Poker exporteras i 2192 × 2992 px och tarot i 2400 × 4000 px, båda vid 800 ppi. MPC:s dokumenterade uppladdningsminimum är 822 × 1122 respektive 897 × 1497 px. Källfotots effektiva upplösning kontrolleras separat mot 300 ppi eller ett uttryckligt dokumenterat undantag för en vald tarotbild.")}</p>
          {profileError && (
            <p className="profile-error" role="alert">
              {profileError}
            </p>
          )}
          <button type="button" className="primary" onClick={applyProfile}>{t("Använd tryckprofil")}</button>
        </section>
      )}
    </div>
  );
}
function PublicCardSetting({ id, csrf, eligible }) {
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    setSelected(null);
    setError("");
    fetch("/api/admin/public-cards", { cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error(t("Kortvalet kunde inte hämtas."));
        return response.json();
      })
      .then(data => { if (!cancelled) setSelected(data.ids.includes(id)); })
      .catch(err => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [id]);
  const change = async value => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/public-cards/${encodeURIComponent(id)}`, {
        method: "PUT", headers: { "Content-Type": "application/json", "x-matrik-csrf": csrf },
        body: JSON.stringify({ selected: value }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || t("Kortvalet kunde inte sparas."));
      setSelected(data.ids.includes(id));
    } catch (err) {
      setError(err.message);
      const response = await fetch("/api/admin/public-cards", { cache: "no-store" }).catch(() => null);
      if (response?.ok) setSelected((await response.json()).ids.includes(id));
    } finally { setBusy(false); }
  };
  return <div className="public-card-setting">
    <label className="checkbox-field">
      <input type="checkbox" checked={selected === true} disabled={selected === null || busy || (!eligible && !selected)}
        onChange={event => change(event.target.checked)} />
      {t("Visa på den publika webbplatsen")}
    </label>
    <p>{t("Valet sparas direkt. Aktiva recept och de två godkända exemplen kan visas.")}</p>
    {error && <p role="alert">{error}</p>}
  </div>;
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  multiline = false,
  rows = 4,
}) {
  return (
    <label className="field">
      <span>{t(label)}</span>
      {multiline ? (
        <textarea
          rows={rows}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          type={type}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  );
}
const blankLine = {
  ingredientId: "",
  name: "",
  displayName: "",
  quantity: "",
  cardVisibility: "Visa",
  quantityMode: "Exakt",
  purchaseMode: "Beräkna",
  canExclude: false,
  displayOrder: "",
  unit: "",
  required: true,
  note: "",
  scaling: "Proportionell",
  rounding: "",
  purchaseUnit: "",
  packageSize: "",
  purchaseNote: "",
};
function IngredientEditor({
  lines,
  options,
  update,
  modesAvailable,
  orderAvailable,
  canExcludeAvailable,
}) {
  const change = (index, key, value) =>
    update(
      lines.map((line, i) => (i === index ? { ...line, [key]: value } : line)),
    );
  return (
    <section className="ingredients">
      <div className="section-head">
        <div>
          <p className="eyebrow">{t("Relationer i Sheet")}</p>
          <h3>{t("Ingredienser")}</h3>
        </div>
        <button
          className="secondary"
          onClick={() => update([...lines, { ...blankLine }])}
        >{t("+ Lägg till")}</button>
      </div>
      {displayIngredientEntries(lines).map(({ line, index: i }, position) => (
        <div className="ingredient" key={`${line.ingredientId}-${i}`}>
          <div className="ingredient-top">
            <span className="number">
              {String(position + 1).padStart(2, "0")}
            </span>
            <IngredientIcon ingredientId={line.ingredientId} />
            <select
              aria-label={t("Välj ingrediens")}
              value={line.ingredientId || ""}
              onChange={(e) => {
                const option = options.find((x) => x.id === e.target.value);
                update(
                  lines.map((item, n) =>
                    n === i
                      ? {
                          ...item,
                          ingredientId: option?.id || "",
                          name: option?.name || "",
                          displayName: "",
                          unit: item.unit || option?.defaultUnit || "",
                        }
                      : item,
                  ),
                );
              }}
            >
              <option value="">{t("Ny ingrediens…")}</option>
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {ingredientName({ ...option, ingredientId: option.id })}
                </option>
              ))}
            </select>
            <input
              aria-label={t("Ingrediensnamn")}
              placeholder={t("Namn på ny ingrediens")}
              value={line.name}
              onChange={(e) => change(i, "name", e.target.value)}
              disabled={Boolean(line.ingredientId)}
            />
            <button
              className="icon"
              title={t("Ta bort")}
              onClick={() => update(lines.filter((_, n) => n !== i))}
            >
              <UiIcon name="close" />
            </button>
          </div>
          {ingredientDisplayName(line) !== line.name && (
            <p className="ingredient-display-name">
              {ingredientDisplayName(line)}
            </p>
          )}
          <Field
            label={t("Visningsnamn på kort")}
            value={line.displayName || ""}
            onChange={(v) => change(i, "displayName", v)}
          />
          {orderAvailable && (
            <Field
              label="Visningsordning"
              value={line.displayOrder || ""}
              onChange={(v) => change(i, "displayOrder", v)}
            />
          )}
          {modesAvailable && (
            <div className="ingredient-fields">
              {[
                ["cardVisibility", "Kortvisning", ["Visa", "Dölj"]],
                ["quantityMode", t("Mängdläge"), ["Exakt", "Ungefärlig", "Ingen"]],
                [
                  "purchaseMode",
                  t("Inköpsläge"),
                  ["Beräkna", "Kontrollera hemma", "Utelämna"],
                ],
              ].map(([key, label, values]) => (
                <label className="field" key={key}>
                  <span>{label}</span>
                  <select
                    value={line[key] || values[0]}
                    onChange={(event) => change(i, key, event.target.value)}
                  >
                    {values.map((value) => (
                      <option key={value} value={value}>{t(value)}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}
          <div className="ingredient-fields">
            <Field
              label={t("Basmängd")}
              value={line.quantity}
              onChange={(v) => change(i, "quantity", v)}
            />
            <Field
              label="Enhet"
              value={line.unit}
              onChange={(v) => change(i, "unit", v)}
            />
            <label className="field">
              <span>{t("Skalning")}</span>
              <select
                value={line.scaling}
                onChange={(e) => change(i, "scaling", e.target.value)}
              >
                {[
                  "Proportionell",
                  "Hela enheter",
                  "Fast",
                  "Personspecifik",
                ].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t("Mängdroll")}</span>
              <select value={line.quantityRole || ""} onChange={e => change(i, "quantityRole", e.target.value)}>
                <option value="">{t("Automatiskt")}</option>
                {quantityRoles.map(role => <option key={role} value={role}>{t(roleLabels[role])}</option>)}
              </select>
            </label>
            <Field
              label="Avrundning"
              value={line.rounding}
              onChange={(v) => change(i, "rounding", v)}
            />
            <Field
              label={t("Förberedelse / anmärkning")}
              value={line.note}
              onChange={(v) => change(i, "note", v)}
            />
            <Field
              label={t("Inköpsenhet")}
              value={line.purchaseUnit}
              onChange={(v) => change(i, "purchaseUnit", v)}
            />
            <Field
              label={t("Förpackningsstorlek")}
              value={line.packageSize}
              onChange={(v) => change(i, "packageSize", v)}
            />
            <Field
              label={t("Inköpsnotering")}
              value={line.purchaseNote}
              onChange={(v) => change(i, "purchaseNote", v)}
            />
            <label className="check">
              <input
                type="checkbox"
                checked={Boolean(line.required)}
                onChange={(e) => change(i, "required", e.target.checked)}
              />{" "}{t("Obligatorisk")}</label>
            {canExcludeAvailable && line.required && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={Boolean(line.canExclude)}
                  onChange={(e) => change(i, "canExclude", e.target.checked)}
                />{" "}{t("Förvald men kan väljas bort")}</label>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}
function PreparationEditor({ preparations, options, hasPreparations, update }) {
  const change = (index, key, value) =>
    update(
      preparations.map((item, i) =>
        i === index ? { ...item, [key]: value } : item,
      ),
    );
  const add = () =>
    update([
      ...preparations,
      {
        id: "",
        type: options.type?.[0] || "",
        leadMinutes: 0,
        timingType: options.timingType?.[0] || "",
        instruction: "",
        condition: "",
        priority: options.priority?.[0] || "",
        active: true,
        note: "",
      },
    ]);
  const select = (index, key, label) => {
    const values = [
      ...new Set(
        [preparations[index][key], ...(options[key] || [])].filter(Boolean),
      ),
    ];
    return (
      <label className="field">
        <span>{label}</span>
        <select
          value={preparations[index][key] || ""}
          onChange={(event) => change(index, key, event.target.value)}
        >
          {!values.length && <option value="">{t("Inga val i Sheet")}</option>}
          {values.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
    );
  };
  return (
    <section className="preparations">
      <div className="section-head">
        <div>
          <p className="eyebrow">{t("Rätt-förberedelser i Sheet")}</p>
          <h3>{t("Förberedelser")}</h3>
        </div>
        <button className="secondary" onClick={add}>{t("+ Lägg till")}</button>
      </div>
      <p className="sheet-indicator">{t("Har förberedelser i Sheet:")}{" "}
        <strong>{hasPreparations ? "Ja" : "Nej"}</strong>{t("· beräknas av Sheet efter sparning")}</p>
      {!preparations.length && (
        <p className="empty-preparations">{t("Inga förberedelser för den här rätten.")}</p>
      )}
      {preparations.map((preparation, i) => (
        <div className="preparation" key={preparation.id || `new-${i}`}>
          <div className="preparation-head">
            <span className="number">{preparation.id || `Ny ${i + 1}`}</span>
            <button
              className="icon"
              title={t("Ta bort förberedelse")}
              aria-label={t("Ta bort förberedelse")}
              onClick={() => update(preparations.filter((_, n) => n !== i))}
            >
              <UiIcon name="close" />
            </button>
          </div>
          <div className="preparation-fields">
            {select(i, "type", "Typ")}
            {select(i, "timingType", "Tidpunktstyp")}
            <label className="field">
              <span>{t("Ledtid (min)")}</span>
              <input
                type="number"
                min="0"
                step="1"
                value={preparation.leadMinutes ?? ""}
                onChange={(event) =>
                  change(i, "leadMinutes", event.target.value)
                }
              />
            </label>
            {select(i, "priority", "Prioritet")}
            <div className="preparation-wide">
              <Field
                label="Instruktion"
                value={preparation.instruction}
                onChange={(value) => change(i, "instruction", value)}
                multiline
                rows={3}
              />
            </div>
            <Field
              label="Villkor"
              value={preparation.condition}
              onChange={(value) => change(i, "condition", value)}
            />
            <Field
              label="Anteckning"
              value={preparation.note}
              onChange={(value) => change(i, "note", value)}
            />
            <label className="check">
              <input
                type="checkbox"
                checked={Boolean(preparation.active)}
                onChange={(event) => change(i, "active", event.target.checked)}
              />{" "}{t("Aktiv")}</label>
          </div>
        </div>
      ))}
    </section>
  );
}
function App() {
  const [language, setLanguage] = useLanguage();
  const installState = useInstall();
  const startLogin = (method) => {
    localStorage.setItem("matrik.authLocked", "1");
    sessionStorage.setItem("matrik.loginAttempt", "1");
    if (method === "google") beginGoogleLoginAttempt();
  };
  const initialParams = new URLSearchParams(location.search);
  useEffect(() => {
    if (initialParams.has("login_error")) clearPendingLoginMethod();
  }, []);
  const initialSection = initialParams.has("settings")
    ? "settings"
    : initialParams.has("admin")
      ? "admin"
      : initialParams.has("recipe")
        ? "recipe"
        : initialParams.has("recipes")
          ? "recipes"
          : initialParams.has("shopping")
            ? "shopping"
            : "plan";
  const cropSaveTimer = useRef(null);
  const listScrollRef = useRef(0);
  const libraryScrollRef = useRef(0);
  const recipeListRef = useRef(null);
  const recipeListScrollRef = useRef(0);
  const editorScrollRef = useRef(null);
  const rightScrollRef = useRef(null);
  const [status, setStatus] = useState(null),
    [statusError, setStatusError] = useState(null),
    [catalogRequest, setCatalogRequest] = useState({
      phase: "loading",
      data: null,
      error: null,
      generation: 0,
    }),
    [selected, setSelected] = useState(null),
    [draft, setDraft] = useState(null),
    [preview, setPreview] = useState(null),
    [search, setSearch] = useState(""),
    [showCatalogScanner, setShowCatalogScanner] = useState(false),
    [recipeTypeFilter, setRecipeTypeFilter] = useState("Alla"),
    [message, setMessage] = useState(""),
    [saving, setSaving] = useState(false),
    [pendingVariantId, setPendingVariantId] = useState(null),
    [pendingRecipeId, setPendingRecipeId] = useState(null),
    [pendingImageData, setPendingImageData] = useState(null),
    [imageFeedback, setImageFeedback] = useState(""),
    [imageRefresh, setImageRefresh] = useState({}),
    [section, setSection] = useState(initialSection),
    [settingsSection, setSettingsSection] = useState(() =>
      new URLSearchParams(location.search).get("settings"),
    ),
    [settingsReturnTo, setSettingsReturnTo] = useState("plan"),
    [planRecipeRequest, setPlanRecipeRequest] = useState(null),
    [planOverviewSignal, setPlanOverviewSignal] = useState(0),
    [adminView, setAdminView] = useState(
      initialParams.get("admin") && initialParams.get("admin") !== "1"
        ? "editor"
        : "home",
    ),
    [recipeReturnTo, setRecipeReturnTo] = useState(
      () => window.history.state?.matrikRecipeFrom || "recipes",
    );
  const [recipeMeal, setRecipeMeal] = useState(
    () => window.history.state?.matrikRecipeMeal || null,
  );
  const [activeHouseholdId, setActiveHouseholdId] = useState(null);
  const [mobileLayout, setMobileLayout] = useState(() => matchMedia("(max-width: 800px)").matches);
  const [temporaryLanguage, setTemporaryLanguage] = useState(null);
  const [preferenceError, setPreferenceError] = useState("");
  const preferenceQueue = useRef(Promise.resolve());
  const preferenceVersion = useRef(0);
  const preferences = { ...defaultRecipePreferences, ...status?.recipePreferences };
  const contentLanguage = temporaryLanguage || preferences.recipeLanguage || language;
  useEffect(() => {
    const query = matchMedia("(max-width: 800px)");
    const changed = () => setMobileLayout(query.matches);
    query.addEventListener("change", changed);
    return () => query.removeEventListener("change", changed);
  }, []);
  useEffect(() => {
    const saved = status?.accountId && sessionStorage.getItem("matrik.recipe-language." + status.accountId);
    setTemporaryLanguage(saved || null);
    setPreferenceError("");
  }, [status?.accountId]);
  const changeRecipeLanguage = (code) => {
    setTemporaryLanguage(code);
    if (status?.accountId) sessionStorage.setItem("matrik.recipe-language." + status.accountId, code);
  };
  const saveRecipePreferences = (patch) => {
    const accountId = status?.accountId;
    if (!accountId) return;
    const version = ++preferenceVersion.current;
    setPreferenceError("");
    setStatus(current => current?.accountId === accountId ? {
      ...current, recipePreferences: { ...current.recipePreferences, ...patch },
    } : current);
    if ("recipeLanguage" in patch || "quickEnabled" in patch || "quickLanguages" in patch) {
      setTemporaryLanguage(null);
      sessionStorage.removeItem("matrik.recipe-language." + accountId);
    }
    preferenceQueue.current = preferenceQueue.current.catch(() => {}).then(async () => {
      const response = await fetch("/api/account/recipe-preferences", {
        method: "PATCH", headers: { "Content-Type": "application/json", "x-matrik-csrf": status.csrf },
        body: JSON.stringify(patch),
      });
      if (!response.ok) throw new Error("Kunde inte spara receptinställningarna.");
      const saved = await response.json();
      if (version === preferenceVersion.current) setStatus(current => current?.accountId === accountId
        ? { ...current, recipePreferences: saved } : current);
    }).catch(async () => {
      if (version !== preferenceVersion.current) return;
      setPreferenceError(t("Kunde inte spara receptinställningarna."));
      try {
        const response = await fetch("/api/status", { cache: "no-store" });
        const fresh = await response.json();
        if (fresh.accountId === accountId) setStatus(current => current?.accountId === accountId
          ? { ...current, recipePreferences: fresh.recipePreferences } : current);
      } catch {}
    });
  };
  useEffect(() => {
    const changed = (event) => setStatus((current) => current?.accountId === event.detail.accountId
      ? { ...current, displayName: event.detail.displayName } : current);
    window.addEventListener("matrik:account-name-changed", changed);
    return () => window.removeEventListener("matrik:account-name-changed", changed);
  }, []);
  useEffect(() => {
    if (!status?.accountId) return;
    const pendingKey = `matrik.language.pending.${status.accountId}`;
    const localKey = `matrik.language.account.${status.accountId}`;
    const saved = localStorage.getItem(localKey);
    let pending = localStorage.getItem(pendingKey);
    const publicPending = localStorage.getItem("matrik.language.public.pending");
    if (languages.some(item => item.code === publicPending)) {
      pending = publicPending;
      localStorage.setItem(pendingKey, pending);
      localStorage.removeItem("matrik.language.public.pending");
    }
    if (!pending && !saved && !status.language && localStorage.getItem("matrik.language.prelogin.explicit") === "1") {
      pending = initialLanguage();
      localStorage.setItem(pendingKey, pending);
    }
    if (pending) setLanguage(pending);
    if (pending && pending === status.language) {
      localStorage.removeItem(pendingKey);
      localStorage.setItem(localKey, pending);
    }
    if (pending && pending !== status.language) {
      fetch("/api/account/language", { method: "PATCH", headers: { "Content-Type": "application/json", "x-matrik-csrf": status.csrf }, body: JSON.stringify({ language: pending }) })
        .then((response) => { if (!response.ok) throw new Error("language save failed"); if (localStorage.getItem(pendingKey) === pending) localStorage.removeItem(pendingKey); localStorage.setItem(localKey, pending); setStatus((current) => current?.accountId === status.accountId ? { ...current, language: pending } : current); })
        .catch(() => {});
    } else if (status.language) { localStorage.setItem(localKey, status.language); localStorage.setItem("matrik.language.prelogin", status.language); setLanguage(status.language); }
    else if (saved) setLanguage(saved);
    else setLanguage(initialLanguage());
  }, [status?.accountId, status?.language, status?.csrf]);
  const changeLanguage = (next) => {
    localStorage.removeItem("matrik.language.public.pending");
    setLanguage(next);
    localStorage.setItem("matrik.language.prelogin", next);
    if (!status?.accountId) { localStorage.setItem("matrik.language.prelogin.explicit", "1"); return; }
    localStorage.setItem(`matrik.language.account.${status.accountId}`, next);
    localStorage.setItem(`matrik.language.pending.${status.accountId}`, next);
    fetch("/api/account/language", { method: "PATCH", headers: { "Content-Type": "application/json", "x-matrik-csrf": status.csrf }, body: JSON.stringify({ language: next }) })
      .then((response) => { if (!response.ok) throw new Error("language save failed"); const pendingKey = `matrik.language.pending.${status.accountId}`; if (localStorage.getItem(pendingKey) === next) localStorage.removeItem(pendingKey); setStatus((current) => current?.accountId === status.accountId ? { ...current, language: next } : current); })
      .catch(() => {});
  };
  useEffect(() => {
    const changed = event => changeLanguage(event.detail);
    window.addEventListener("matrik:public-language", changed);
    return () => window.removeEventListener("matrik:public-language", changed);
  }, [status?.accountId, status?.csrf]);
  useEffect(() => {
    if (!status?.accountId || !status.csrf) return;
    const retryPendingLanguage = () => {
      const pendingKey = `matrik.language.pending.${status.accountId}`;
      const pending = localStorage.getItem(pendingKey);
      if (!pending || !languages.some(item => item.code === pending)) return;
      fetch("/api/account/language", { method: "PATCH", headers: { "Content-Type": "application/json", "x-matrik-csrf": status.csrf }, body: JSON.stringify({ language: pending }) })
        .then((response) => {
          if (!response.ok) throw new Error("language save failed");
          if (localStorage.getItem(pendingKey) === pending) localStorage.removeItem(pendingKey);
          setStatus((current) => current?.accountId === status.accountId ? { ...current, language: pending } : current);
        })
        .catch(() => {});
    };
    window.addEventListener("online", retryPendingLanguage);
    return () => window.removeEventListener("online", retryPendingLanguage);
  }, [status?.accountId, status?.csrf]);
  useEffect(() => { if (status?.authenticated) recordInstallVisit(); }, [status?.authenticated]);

  const applyStatus = (next) => {
    completePendingLoginMethodAfterSuccess(Boolean(next?.authenticated));
    const memberships = next?.memberships || [];
    const previous = householdContext();
    if (previous.accountId && previous.accountId === next?.accountId && previous.householdId &&
      !memberships.some((item) => item.householdId === previous.householdId))
      void purgeHouseholdOfflineData(previous.accountId, previous.householdId).catch(() => {});
    const preferred = next?.accountId ? localStorage.getItem(preferredHouseholdKey(next.accountId)) : null;
    const chosen = memberships.find((item) => item.householdId === preferred) ||
      memberships.find((item) => item.visible) || memberships[0];
    const id = chosen?.householdId || null;
    setHouseholdContext(next?.accountId || null, id);
    setActiveHouseholdId(id);
    setStatus(next);
  };
  const [syncState, setSyncState] = useState({
    pending: 0,
    error: "",
    retryable: false,
    online: true,
    localPending: 0,
    lastSuccess: "",
  });
  const [showSyncSpinner, setShowSyncSpinner] = useState(false);
  const [showPendingStatus, setShowPendingStatus] = useState(false);
  const [showSyncDetails, setShowSyncDetails] = useState(false);
  const [connectionToast, setConnectionToast] = useState("");
  const previousProblem = useRef(false);
  useEffect(() => {
    const requireLogin = () => {
      setStatus((current) => ({
        ...current,
        configured: true,
        authenticated: false,
      }));
      setMessage(t("Sessionen har upphört. Logga in igen för att fortsätta."));
    };
    window.addEventListener("matrik:auth-required", requireLogin);
    return () =>
      window.removeEventListener("matrik:auth-required", requireLogin);
  }, []);
  useEffect(() => {
    const showUnfinishedLogin = () => {
      if (
        document.visibilityState === "visible" &&
        status?.authenticated === false &&
        sessionStorage.getItem("matrik.loginAttempt") === "1"
      ) {
        sessionStorage.removeItem("matrik.loginAttempt");
        clearPendingLoginMethod();
        setMessage(t("Inloggningen slutfördes inte. Försök igen."));
      }
    };
    document.addEventListener("visibilitychange", showUnfinishedLogin);
    return () =>
      document.removeEventListener("visibilitychange", showUnfinishedLogin);
  }, [status?.authenticated]);
  useEffect(() => {
    if (!status?.authenticated || status.needsRegistration || !activeHouseholdId || section !== "recipes" || showCatalogScanner || showSyncDetails || syncState.pending || syncState.localPending || installState.installed || !canRecommendInstall()) {
      installState.setRecommendation(false);
      return;
    }
    const timer = setTimeout(() => installState.setRecommendation(true), 15_000);
    return () => clearTimeout(timer);
  }, [status?.authenticated, status?.needsRegistration, activeHouseholdId, section, showCatalogScanner, showSyncDetails, syncState.pending, syncState.localPending, installState.installed]);
  useEffect(() => {
    const problem = !syncState.online || Boolean(syncState.error);
    if (previousProblem.current && !problem && !syncState.localPending) {
      setConnectionToast(t("Matrik är synkroniserad igen."));
    }
    previousProblem.current =
      problem || (previousProblem.current && syncState.localPending > 0);
    if (
      !problem &&
      !syncState.pending &&
      !syncState.localPending &&
      showSyncDetails
    )
      toggleSyncDetails();
  }, [
    syncState.online,
    syncState.error,
    syncState.pending,
    syncState.localPending,
  ]);
  useEffect(() => {
    if (!connectionToast) return;
    const timer = setTimeout(() => setConnectionToast(""), 3500);
    return () => clearTimeout(timer);
  }, [connectionToast]);
  const toggleSyncDetails = () => {
    if (showSyncDetails) {
      if (window.history.state?.matrikSyncDetails) window.history.back();
      else setShowSyncDetails(false);
    } else {
      window.history.pushState(
        { ...window.history.state, matrikSyncDetails: true },
        "",
        window.location.href,
      );
      setShowSyncDetails(true);
    }
  };
  useEffect(() => {
    if (!showSyncDetails) return;
    const outside = (event) => {
      if (!event.target.closest?.(".global-sync")) toggleSyncDetails();
    };
    const back = () => setShowSyncDetails(false);
    document.addEventListener("pointerdown", outside);
    window.addEventListener("popstate", back);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("popstate", back);
    };
  }, [showSyncDetails]);
  useEffect(() => subscribeSync(setSyncState), []);
  useEffect(() => {
    let active = true;
    const probe = async () => {
      try {
        const response = await fetch("/api/status?probe=1", {
          cache: "no-store",
          signal: AbortSignal.timeout(4500),
        });
        if (active) {
          setServerOnline(response.ok);
          if (response.ok) {
            const current = await response.json();
            applyStatus(current);
            setTimeout(
              () => window.dispatchEvent(new Event("matrik:retry-save")),
              0,
            );
          }
        }
      } catch {
        if (active) setServerOnline(false);
      }
    };
    void probe();
    const timer = setInterval(probe, 15000);
    const onVisible = () => {
      if (!document.hidden) void probe();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", probe);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", probe);
    };
  }, []);
  useEffect(() => {
    if (!syncState.pending) {
      setShowSyncSpinner(false);
      return;
    }
    const timer = setTimeout(() => setShowSyncSpinner(true), 1000);
    return () => clearTimeout(timer);
  }, [syncState.pending]);
  useEffect(() => {
    if (!syncState.localPending || !syncState.online || syncState.error) {
      setShowPendingStatus(false);
      return;
    }
    const timer = setTimeout(() => setShowPendingStatus(true), 1000);
    return () => clearTimeout(timer);
  }, [Boolean(syncState.localPending), syncState.online, syncState.error]);
  const showWeekPlan = section === "plan" || section === "shopping";
  const showSettings = section === "settings";
  const visibleMemberships = (status?.memberships || []).filter((item) => item.visible);
  const syncConflict = /annan enhet|konflikt/i.test(syncState.error);
  useEffect(() => {
    if (section !== "recipes") return;
    requestAnimationFrame(() => window.scrollTo(0, libraryScrollRef.current));
  }, [section]);
  useEffect(() => {
    if (
      section !== "recipes" &&
      !(section === "admin" && adminView === "recipes")
    )
      return;
    requestAnimationFrame(() => {
      if (recipeListRef.current)
        recipeListRef.current.scrollTop = recipeListScrollRef.current;
    });
  }, [section, adminView]);
  const imageDataCache = useRef(new Map());
  const selectionContextRef = useRef("");
  const rememberImageData = (recipe, dataUrl) => {
    if (!dataUrl) return;
    const key = recipeImageKey(recipe);
    imageDataCache.current.delete(key);
    imageDataCache.current.set(key, dataUrl);
    while (imageDataCache.current.size > 6)
      imageDataCache.current.delete(imageDataCache.current.keys().next().value);
  };
  const cachedImageData = (recipe, baseRecipe = recipe) => {
    const key = recipeImageKey(recipe);
    const cached = imageDataCache.current.get(key);
    if (cached) return cached;
    if (recipe.imageId !== baseRecipe.imageId) return null;
    const sidebarImage = document.querySelector(
      `.recipe-item[data-recipe-id="${recipe.id}"] img`,
    );
    const dataUrl = loadedImageDataUrl(sidebarImage);
    if (dataUrl) rememberImageData(recipe, dataUrl);
    return dataUrl;
  };
  const catalog = catalogRequest.data;
  setQuantityConfig(catalog?.quantity?.config);
  useEffect(() => {
    if (catalog?.recipes) warmRecipeImages(catalog.recipes);
  }, [catalogRequest.generation]);
  const [frontStyle, setFrontStyle] = useState(() => {
    try {
      const saved = localStorage.getItem("matrik.settings.frontStyle");
      return FRONT_STYLES.some((style) => style.id === saved) ? saved : "panel";
    } catch {
      return "panel";
    }
  });
  const [printProfile, setPrintProfile] = useState(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem("matrik.settings.printProfile"),
      );
      const preset = PRINT_PROFILES.find((item) => item.id === saved?.id);
      if (preset) return preset;
      return printProfileErrors(saved).length ? DEFAULT_PRINT_PROFILE : saved;
    } catch {
      return DEFAULT_PRINT_PROFILE;
    }
  });
  const [deckJob, setDeckJob] = useState(null);
  useEffect(() => {
    try {
      localStorage.setItem("matrik.settings.frontStyle", frontStyle);
    } catch {}
  }, [frontStyle]);
  useEffect(() => {
    try {
      localStorage.setItem(
        "matrik.settings.printProfile",
        JSON.stringify(printProfile),
      );
    } catch {}
  }, [printProfile]);
  const load = async () => {
    try {
      if (await inspectLegacyPendingChanges()) {
        setStatusError(t("Osynkroniserade ändringar från föregående Matrik-version finns på den här enheten. Öppna den tidigare versionen och synkronisera dem innan migreringen slutförs. Kontakta den som sköter Matrik om den inte längre går att öppna."));
        return;
      }
    } catch {
      setStatusError(t("Det gick inte att kontrollera äldre lokala ändringar. Kontakta den som sköter Matrik innan migreringen slutförs."));
      return;
    }
    setStatusError(null);
    setCatalogRequest((current) => ({
      ...current,
      phase: "loading",
      error: null,
    }));
    const authLocked = localStorage.getItem("matrik.authLocked") === "1";
    const [storedStatus, storedCatalog] = await Promise.all([
      readOfflineData("/api/status"),
      readOfflineData("/api/catalog"),
    ]);
    const savedStatus = authLocked ? null : storedStatus;
    const savedCatalog = authLocked ? null : storedCatalog;
    if (
      savedStatus?.configured &&
      savedStatus?.authenticated &&
      Array.isArray(savedCatalog?.recipes)
    ) {
      applyStatus(savedStatus);
      setCatalogRequest((current) => ({
        phase: "success",
        data: savedCatalog,
        error: null,
        generation: current.generation + 1,
      }));
    }
    let state;
    try {
      if (authLocked) {
        const response = await fetch("/api/status?probe=1", {
          cache: "no-store",
          signal: AbortSignal.timeout(4500),
        });
        if (!response.ok) throw new Error(`Fel ${response.status}`);
        state = await response.json();
        if (state.authenticated) {
          if (storedStatus?.accountId !== state.accountId) {
            const pending = await inspectPendingActionsForLogout();
            let pendingChecks = 0;
            try {
              pendingChecks = Object.keys(localStorage)
                .filter((key) => key.startsWith("matrik.pendingMealChecks:"))
                .reduce((sum, key) => sum + (JSON.parse(localStorage.getItem(key) || "null")?.actions?.length || 0), 0);
            } catch {}
            if (pending?.actions?.length || pendingChecks) {
          setStatusError(
                t("Lokala ändringar från ett annat konto väntar fortfarande. Logga in med det tidigare kontot och synkronisera dem först."),
              );
              return;
            }
            await clearOfflineData();
          }
          localStorage.removeItem("matrik.authLocked");
          sessionStorage.removeItem("matrik.loginAttempt");
          await saveOfflineData("/api/status", state);
        }
      } else {
        state = await json("/api/status");
        if (state.authenticated && storedStatus?.accountId && storedStatus.accountId !== state.accountId) {
          const pending = await inspectPendingActionsForLogout();
          let pendingChecks = 0;
          for (const key of Object.keys(localStorage).filter((item) => item.startsWith("matrik.pendingMealChecks:")))
            pendingChecks += JSON.parse(localStorage.getItem(key) || "null")?.actions?.length || 0;
          if (pending?.actions?.length || pendingChecks) {
            setStatusError(t("Lokala ändringar från ett annat konto väntar fortfarande. Logga in med det tidigare kontot och synkronisera dem först."));
            return;
          }
          await clearOfflineData();
          await saveOfflineData("/api/status", state);
        }
      }
      applyStatus(state);
    } catch (error) {
      if (authLocked) {
        setStatus({ configured: true, authenticated: false });
        setCatalogRequest({ phase: "success", data: null, error: null });
        setMessage(
          t("Inloggning kräver kontakt med servern. Anslut och försök igen."),
        );
        return;
      }
      if (!savedStatus?.authenticated || !Array.isArray(savedCatalog?.recipes))
        setStatusError(
          t("Matrik saknar sparade recept för offline-start. Anslut till servern och öppna appen igen."),
        );
      return;
    }
    if (!state.authenticated) {
      if (
        !initialParams.has("login_error") &&
        sessionStorage.getItem("matrik.loginAttempt") === "1"
      ) {
        sessionStorage.removeItem("matrik.loginAttempt");
        setMessage(t("Inloggningen slutfördes inte. Försök igen."));
      }
      setCatalogRequest({ phase: "success", data: null, error: null });
      return;
    }
    try {
      const data = await json("/api/catalog");
      if (!Array.isArray(data.recipes))
        throw new Error("Receptregistret gav ett ogiltigt svar.");
      setCatalogRequest((current) => ({
        phase: "success",
        data,
        error: null,
        generation: current.generation + 1,
      }));
    } catch (error) {
      if (!Array.isArray(savedCatalog?.recipes))
        setCatalogRequest({ phase: "error", data: null, error: error.message });
    }
  };
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    if (!catalog) return;
    const openFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      setShowCatalogScanner(
        params.has("recipes") && window.location.hash === "#scan-card",
      );
      const id = params.get("admin") || params.get("recipe");
      setSettingsSection(params.get("settings"));
      setSection(
        params.has("settings")
          ? "settings"
          : params.has("admin")
            ? "admin"
            : params.has("recipe")
              ? "recipe"
              : params.has("recipes")
                ? "recipes"
                : params.has("shopping")
                  ? "shopping"
                  : "plan",
      );
      const currentId = id === "M051" && !catalog.recipes.some(r => r.id === id) ? "M039" : id;
      if (currentId !== id) {
        const url = new URL(window.location.href);
        url.searchParams.set(params.has("admin") ? "admin" : "recipe", "M039");
        window.history.replaceState({}, "", url);
      }
      if (
        currentId &&
        catalog.recipes.some((recipe) => recipe.id === currentId)
      ) {
        setSelected(currentId);
        if (params.has("admin")) setAdminView("editor");
      } else {
        setSelected(null);
        setDraft(null);
        setPreview(null);
        if (params.has("admin")) setAdminView("home");
      }
    };
    openFromUrl();
    window.addEventListener("popstate", openFromUrl);
    return () => window.removeEventListener("popstate", openFromUrl);
  }, [catalogRequest.generation]);
  useEffect(() => {
    if (!selected || !catalog) return;
    const recipe = catalog.recipes.find((x) => x.id === selected);
    if (!recipe) return;
    const formatRecipe = recipeForProfile(recipe, printProfile);
    const cached = cachedImageData(formatRecipe, recipe);
    const initial = {
      ...structuredClone(recipe),
      imageDataUrl: cached,
      loadedImageVariantId: cached ? formatRecipe.selectedImageVariantId : null,
    };
    const context = `${selected}:${catalogRequest.generation}`;
    const freshSelection = selectionContextRef.current !== context;
    selectionContextRef.current = context;
    const withFormatImage = (current) =>
      freshSelection || current?.id !== selected
        ? initial
        : {
            ...current,
            imageDataUrl: cached,
            loadedImageVariantId: cached
              ? formatRecipe.selectedImageVariantId
              : null,
          };
    setDraft(withFormatImage);
    setPreview(withFormatImage);
    if (cached) return;
    let live = true;
    const controller = new AbortController();
    fetch(
      `/api/recipes/${encodeURIComponent(selected)}/images/${encodeURIComponent(formatRecipe.selectedImageVariantId)}`,
      {
        signal: controller.signal,
      },
    )
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => blob && toDataUrl(blob))
      .then((data) => {
        if (live && data) {
          rememberImageData(formatRecipe, data);
          setDraft((d) =>
            d?.id === selected
              ? {
                  ...d,
                  imageDataUrl: data,
                  loadedImageVariantId: formatRecipe.selectedImageVariantId,
                }
              : d,
          );
          setPreview((d) =>
            d?.id === selected
              ? {
                  ...d,
                  imageDataUrl: data,
                  loadedImageVariantId: formatRecipe.selectedImageVariantId,
                }
              : d,
          );
        }
      })
      .catch(() => {});
    return () => {
      live = false;
      controller.abort();
    };
  }, [selected, catalogRequest.generation, printProfile.id]);
  useEffect(() => {
    editorScrollRef.current?.scrollTo(0, 0);
    rightScrollRef.current?.scrollTo(0, 0);
  }, [selected]);
  useEffect(() => {
    if (!draft) return;
    const timer = setTimeout(() => setPreview(structuredClone(draft)), 600);
    return () => clearTimeout(timer);
  }, [draft]);
  const typedRecipes = filterRecipes(
    section === "admin"
      ? catalog?.recipes || []
      : currentRecipes(catalog?.recipes || []),
    recipeTypeFilter,
  );
  const recipeMatches = rankRecipeMatches(typedRecipes, search);
  const recipes = recipeMatches.map(({ recipe }) => recipe);
  const edit = (key, value) => setDraft((d) => ({ ...d, [key]: value }));
  const selectRecipe = (id, destination = "recipe", meal = null) => {
    if (destination === "recipe") {
      setRecipeReturnTo(
        ["plan", "shopping"].includes(section) ? section : "recipes",
      );
      setRecipeMeal(meal);
    }
    if (section === "recipes") {
      listScrollRef.current = window.scrollY;
      libraryScrollRef.current = window.scrollY;
    }
    const recipe = catalog?.recipes.find((r) => r.id === id);
    if (recipe) {
      const formatRecipe = recipeForProfile(recipe, printProfile);
      const imageDataUrl = cachedImageData(formatRecipe, recipe);
      const initial = {
        ...structuredClone(recipe),
        imageDataUrl,
        loadedImageVariantId: imageDataUrl
          ? formatRecipe.selectedImageVariantId
          : null,
      };
      setDraft(initial);
      setPreview(initial);
    }
    setMessage("");
    setImageFeedback("");
    setSelected(id);
    if (destination === "admin") setAdminView("editor");
    const url = new URL(window.location.href);
    for (const key of [
      "plan",
      "shopping",
      "recipes",
      "recipe",
      "admin",
      "settings",
    ])
      url.searchParams.delete(key);
    url.searchParams.set(destination, id);
    url.hash = "";
    window.history.replaceState(
      { ...window.history.state, matrikScroll: window.scrollY },
      "",
      window.location.href,
    );
    window.history.pushState(
      {
        matrikRecipe: true,
        matrikFromLibrary: section === "recipes",
        matrikRecipeFrom: ["plan", "shopping"].includes(section) ? section : "recipes",
        matrikRecipeMeal: meal,
      },
      "",
      url,
    );
    setSection(destination);
    if (window.innerWidth <= 800)
      requestAnimationFrame(() => window.scrollTo(0, 0));
  };
  const openCatalogScanner = () => {
    const url = new URL(window.location.href);
    url.hash = "scan-card";
    window.history.pushState(
      { ...window.history.state, matrikCatalogScan: true },
      "",
      url,
    );
    setShowCatalogScanner(true);
  };
  const closeCatalogScanner = () => {
    if (window.history.state?.matrikCatalogScan) {
      window.history.back();
    } else {
      const url = new URL(window.location.href);
      url.hash = "";
      window.history.replaceState({}, "", url);
      setShowCatalogScanner(false);
    }
  };
  const openScannedRecipe = (rawCode) => {
    const id = cardRecipeId(rawCode);
    if (
      !id ||
      !currentRecipes(catalog?.recipes || []).some((recipe) => recipe.id === id)
    )
      return false;
    const url = new URL(window.location.href);
    url.hash = "";
    window.history.replaceState({}, "", url);
    setShowCatalogScanner(false);
    selectRecipe(id);
    return true;
  };
  const openSection = (next) => {
    const url = new URL(window.location.href);
    url.hash = "";
    for (const key of [
      "plan",
      "shopping",
      "recipes",
      "recipe",
      "admin",
      "settings",
    ])
      url.searchParams.delete(key);
    if (next === "plan" || next === "shopping" || next === "recipes")
      url.searchParams.set(next, "1");
    else if (next === "recipe") url.searchParams.set(next, selected);
    else if (next === "admin") url.searchParams.set("admin", "1");
    if (url.href !== window.location.href)
      window.history[
        window.history.state?.matrikShareMenu ||
        (window.matchMedia("(display-mode: standalone)").matches &&
          ["plan", "shopping", "recipes"].includes(next))
          ? "replaceState"
          : "pushState"
      ]({}, "", url);
    else if (window.history.state?.matrikShareMenu) window.history.back();
    setSection(next);
    if (next === "admin") setAdminView("home");
  };
  const logout = async () => {
    let storedActions;
    try {
      storedActions = await inspectPendingActionsForLogout();
    } catch {
      setMessage(
        t("Det gick inte att kontrollera väntande ändringar. Försök igen senare."),
      );
      return;
    }
    let storedChecks = 0;
    try {
      storedChecks = Object.keys(localStorage)
        .filter((key) => key.startsWith("matrik.pendingMealChecks:"))
        .reduce((sum, key) => sum + (JSON.parse(localStorage.getItem(key) || "null")?.actions?.length || 0), 0);
    } catch {
      setMessage(
        t("Det gick inte att kontrollera väntande ändringar. Försök igen senare."),
      );
      return;
    }
    if (
      syncState.localPending ||
      storedChecks ||
      storedActions?.actions?.length
    ) {
      setShowSyncDetails(true);
      setMessage(t("Synkronisera de lokala ändringarna innan du loggar ut."));
      return;
    }
    localStorage.setItem("matrik.authLocked", "1");
    try {
      await json("/auth/logout", {
        method: "POST",
        headers: { "x-matrik-csrf": status.csrf },
      });
    } catch (error) {
      localStorage.removeItem("matrik.authLocked");
      setMessage(`Kunde inte logga ut: ${error.message}`);
      return;
    }
    try {
      await clearOfflineData();
      location.reload();
    } catch {
      setMessage(
        t("Du är utloggad, men lokalt innehåll kunde inte rensas. Stäng Matrik och kontakta den som sköter appen."),
      );
      setStatus({ configured: true, authenticated: false });
    }
  };
  const openAdminView = (view, fromSettings = false) => {
    openSection("admin");
    if (fromSettings)
      window.history.replaceState({ ...window.history.state, matrikAdminFromSettings: true }, "", window.location.href);
    setAdminView(view);
  };
  const syncGoogle = async () => {
    setMessage(t("Publicerar recept och bilder från Google…"));
    try {
      const result = await json("/api/admin/publish", {
        method:"POST", headers:{"x-matrik-csrf":status.csrf},
      });
      await load();
      setMessage(result.webCards?.warning ? t("Webbkorten kunde inte uppdateras. Publicera katalogen igen.") :
        `${result.recipes} recept och ${result.images} bilder publicerade.`);
    } catch (error) { setMessage(error.message); }
  };
  const openSettings = (target = "1", { replace = false, preserveReturnTo = false } = {}) => {
    if (section !== "settings" && !preserveReturnTo) setSettingsReturnTo(section);
    const url = new URL(window.location.href);
    for (const key of ["plan", "shopping", "recipes", "recipe", "admin"])
      url.searchParams.delete(key);
    url.searchParams.set("settings", target);
    if (url.href !== window.location.href)
      window.history[
        replace || window.history.state?.matrikShareMenu ? "replaceState" : "pushState"
      ]({ matrikSettings: true }, "", url);
    setSettingsSection(target);
    setSection("settings");
  };
  const refreshPlanRecipes = async () => {
    const data = await json("/api/catalog");
    if (!Array.isArray(data.recipes))
      throw new Error("Receptregistret gav ett ogiltigt svar.");
    setCatalogRequest((current) => ({ ...current, data }));
  };
  const save = async () => {
    setSaving(true);
    setMessage("");
    try {
      const { imageDataUrl, ...payload } = draft;
      const saved = await json(`/api/recipes/${draft.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "x-matrik-csrf": status.csrf,
        },
        body: JSON.stringify(payload),
      });
      const updatedCatalog = await json("/api/catalog");
      setDraft(current => current?.id === saved.id ? { ...current, revision: saved.revision,
        qualityExceptions: saved.qualityExceptions || [] } : current);
      setCatalogRequest({
        phase: "success",
        data: updatedCatalog,
        error: null,
        generation: catalogRequest.generation + 1,
      });
      setImageRefresh((current) => ({
        ...current,
        [draft.id]: (current[draft.id] || 0) + 1,
      }));
      setMessage(saved.webCardsWarning ? t("Webbkorten kunde inte uppdateras. Publicera katalogen igen.") : "Sparat i Google Sheets.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSaving(false);
    }
  };
  const upload = async (file) => {
    if (!file) return;
    setMessage("Laddar upp bilden till Google Drive…");
    try {
      const form = new FormData();
      form.append("image", file);
      form.append("printProfile", printProfile.id);
      const result = await json(`/api/recipes/${draft.id}/image`, {
        method: "POST",
        headers: { "x-matrik-csrf": status.csrf },
        body: form,
      });
      const data = await toDataUrl(file);
      const loadedId = recipeForProfile(
        result.recipe,
        printProfile,
      ).selectedImageVariantId;
      setDraft((d) => withImageState(d, result.recipe, data, loadedId));
      setPreview((d) => withImageState(d, result.recipe, data, loadedId));
      setCatalogRequest((current) => ({
        ...current,
        data: {
          ...current.data,
          recipes: current.data.recipes.map((r) =>
            r.id === draft.id
              ? { ...r, ...result.recipe, webImageFocus: r.webImageFocus }
              : r,
          ),
        },
      }));
      setImageRefresh((current) => ({
        ...current,
        [draft.id]: (current[draft.id] || 0) + 1,
      }));
      setMessage(result.webCardsWarning ? t("Webbkorten kunde inte uppdateras. Publicera katalogen igen.") :
        t("Bildvarianten är sparad i Drive och Google Sheets."));
    } catch (error) {
      setMessage(error.message);
    }
  };
  const selectImageVariant = async (variant, thumbnail) => {
    if (!draft) return;
    const activeVariantId = recipeForProfile(
      draft,
      printProfile,
    ).selectedImageVariantId;
    if (variant.id === activeVariantId) {
      setImageFeedback(t("Den här bilden är redan vald."));
      return;
    }
    const recipeId = draft.id;
    setSaving(true);
    setPendingVariantId(variant.id);
    setPendingRecipeId(recipeId);
    setPendingImageData(null);
    setImageFeedback(`Byter till ${variant.description || variant.id}…`);
    setMessage("");
    try {
      const data = await variantDataUrl(recipeId, variant.id, thumbnail);
      rememberImageData({ id: recipeId, imageId: variant.fileId }, data);
      setPendingImageData({ recipeId, variantId: variant.id, dataUrl: data });
      setImageFeedback("Sparar bildvalet…");
      const updated = await json(
        `/api/recipes/${recipeId}/images/${encodeURIComponent(variant.id)}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "x-matrik-csrf": status.csrf,
          },
          body: JSON.stringify({ selected: true, printProfile }),
        },
      );
      setDraft((current) =>
        current?.id === recipeId
          ? withImageState(current, updated, data, variant.id)
          : current,
      );
      setPreview((current) =>
        current?.id === recipeId
          ? withImageState(current, updated, data, variant.id)
          : current,
      );
      setCatalogRequest((current) => ({
        ...current,
        data: {
          ...current.data,
          recipes: current.data.recipes.map((r) =>
            r.id === updated.id
              ? { ...r, ...updated, webImageFocus: r.webImageFocus }
              : r,
          ),
        },
      }));
      setImageFeedback(updated.webCardsWarning ? t("Webbkorten kunde inte uppdateras. Publicera katalogen igen.") : t("Bildvalet är sparat."));
    } catch (error) {
      setImageFeedback(error.message);
    } finally {
      setPendingVariantId(null);
      setPendingRecipeId(null);
      setPendingImageData(null);
      setSaving(false);
    }
  };
  const changeCrop = (crop) => {
    const key =
      printProfile.id === "mpc-tarot" ? "imageCropTarot" : "imageCrop";
    setDraft((current) => ({ ...current, [key]: crop }));
    setPreview((current) => ({ ...current, [key]: crop }));
  };
  const commitCrop = (crop) => {
    if (!draft?.selectedImageVariantId) return;
    const recipeId = draft.id,
      variantId = recipeForProfile(draft, printProfile).selectedImageVariantId;
    clearTimeout(cropSaveTimer.current);
    cropSaveTimer.current = setTimeout(async () => {
      try {
        const updated = await json(
          `/api/recipes/${recipeId}/images/${encodeURIComponent(variantId)}`,
          {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              "x-matrik-csrf": status.csrf,
            },
            body: JSON.stringify({ crop, printProfile }),
          },
        );
        if (selected === recipeId) {
          setDraft((current) =>
            current?.id === recipeId
              ? withImageState(current, updated)
              : current,
          );
          setCatalogRequest((current) => ({
            ...current,
            data: {
              ...current.data,
              recipes: current.data.recipes.map((r) =>
                r.id === updated.id
                  ? { ...r, ...updated, webImageFocus: r.webImageFocus }
                  : r,
              ),
            },
          }));
          setMessage(updated.webCardsWarning ? t("Webbkorten kunde inte uppdateras. Publicera katalogen igen.") : t("Beskärningen är sparad."));
        }
      } catch (error) {
        setMessage(error.message);
      }
    }, 400);
  };
  const exportFile = async (target) => {
    setMessage("");
    try {
      await download(
        target,
        recipeForProfile(draft, printProfile),
        status.csrf,
        frontStyle,
        printProfile,
      );
    } catch (error) {
      setMessage(error.message);
    }
  };
  const exportDeck = async () => {
    setMessage("");
    try {
      const job = await json("/api/export/deck", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-matrik-csrf": status.csrf,
        },
        body: JSON.stringify({ format: printProfile.id.replace("mpc-", "") }),
      });
      setDeckJob(job);
      const poll = async () => {
        try {
          const updated = await json(`/api/export/deck/${job.id}`);
          setDeckJob(updated);
          if (updated.status === "running") setTimeout(poll, 1500);
        } catch (error) {
          setDeckJob({ ...job, status: "error", error: error.message });
        }
      };
      setTimeout(poll, 1500);
    } catch (error) {
      setMessage(error.message);
    }
  };
  if (statusError)
    return (
      <main className="welcome">
        <h1>{t("Kunde inte ansluta till Matrik")}</h1>
        <div className="notice" role="alert">
          {statusError}
        </div>
        <button className="secondary" onClick={load}>{t("Försök igen")}</button>
        {statusError.startsWith(t("Lokala ändringar från ett annat konto")) && (
          <a
            className="primary welcome-login"
            href={location.pathname.startsWith("/join/") ? `/auth/login?return=${encodeURIComponent(location.pathname)}` : "/auth/login"}
            onClick={startLogin}
          >{t("Logga in med tidigare konto")}</a>
        )}
      </main>
    );
  if (!status)
    return (
      <main className="loading" role="status">{t("Laddar Matrik…")}</main>
    );
  if (!status.authenticated)
    return (
      <div className="welcome">
        <LanguageSelect className="welcome-language" compact language={language} onChange={changeLanguage} />
        <div className="welcome-content">
          <div className="welcome-brand">
          <img className="welcome-logo" src="/matrik-logo.png?v=3" alt="Matrik" />
          <p className="eyebrow welcome-tagline">{translate(language, "welcomeTagline")}</p>
          </div>
          <AuthPanel status={status} startLogin={startLogin} />
          {!import.meta.env.DEV && !installState.installed && <InstallControl install={installState.install} language={language} subtle />}
          <InstallDialogs state={installState} language={language} />
          {initialParams.has("login_error") && initialParams.get("login_error") !== "link_required" && (
            <div className="notice" role="alert">
              {initialParams.get("login_error") === "cancelled"
                ? t("Inloggningen avbröts. Försök igen när du vill.")
                : initialParams.get("login_error") === "not_allowed"
                  ? t("Det här Google-kontot är ännu inte godkänt för Matrik. Be systemadministratören lägga till det.")
                : initialParams.get("login_error") === "identity_conflict"
                  ? t("Google-kontot är redan kopplat till ett annat Matrik-konto.")
                : initialParams.get("login_error") === "expired"
                  ? t("Inloggningen tog för lång tid. Försök igen.")
                  : t("Inloggningen kunde inte slutföras. Försök igen eller kontakta den som sköter Matrik.")}
            </div>
          )}
          {message && <div className="notice">{message}</div>}
          <p className="welcome-info-links"><a href={language === "es" ? "/es/om/" : "/om/"}>{t("Om Matrik")}</a> · <a href={language === "es" ? "/es/integritet/" : "/integritet/"}>{t("Integritetspolicy")}</a></p>
        </div>
      </div>
    );
  if (status.needsRegistration || location.pathname.startsWith("/join/"))
    return <HouseholdStart status={status} onLogout={logout} />;
  if (catalogRequest.phase === "loading")
    return (
      <main className="loading" role="status">{t("Laddar Matrik…")}</main>
    );
  if (catalogRequest.phase === "error")
    return (
      <main className="welcome">
        <h1>{t("Kunde inte läsa receptregistret")}</h1>
        <div className="notice" role="alert">
          {catalogRequest.error}
        </div>
        <button className="secondary" onClick={load}>{t("Försök igen")}</button>{" "}
        <a className="primary" href="/auth/login" onClick={startLogin}>{t("Logga in igen")}</a>
      </main>
    );
  if (!activeHouseholdId && ["plan", "shopping", "settings"].includes(section))
    return <HouseholdStart status={status} onRecipes={() => openSection("recipes")} onLogout={logout} />;
  if (section === "admin" && !status.systemAdmin)
    return <main className="welcome"><h1>{t("Åtkomst saknas")}</h1><p>{t("Systemadministratör krävs.")}</p><button className="secondary" onClick={() => openSection("recipes")}>{t("Recept")}</button></main>;
  return (
    <div
      className={`app ${showWeekPlan ? "week-open" : ""} ${showSettings ? "settings-open" : ""} ${section === "recipes" ? "catalog-list-view" : ""} ${["recipes", "recipe"].includes(section) || (section === "admin" && adminView === "recipes") ? "catalog-visible" : ""} ${section === "recipe" || (section === "admin" && adminView === "editor") ? "catalog-detail" : ""} ${section === "admin" && adminView === "editor" ? "recipe-open" : ""}`}
    >
      <InvitationMonitor accountId={status.accountId} inHouseholdView={showSettings && settingsSection === "hushall"} />
      {initialParams.has("login_error") && <div className="oauth-return-notice notice" role="alert">
        {initialParams.get("login_error") === "expired"
          ? t("Google-inloggningen kunde inte slutföras. Försök igen.")
          : initialParams.get("login_error") === "identity_conflict"
            ? t("Google-kontot är redan kopplat till ett annat Matrik-konto.")
          : initialParams.get("login_error") === "cancelled"
            ? t("Google-inloggningen avbröts.")
            : t("Google-inloggningen misslyckades. Försök igen.")}
      </div>}
      <InstallDialogs state={installState} language={language} />
      {preferenceError && <p className="notice" role="alert">{preferenceError}</p>}
      <aside className="sidebar">
        <div className="sidebar-header">
          <a
            className="logo"
            href="?plan=1"
            aria-label={t("Matrik - Startsida")}
            onClick={(event) => {
              event.preventDefault();
              setPlanOverviewSignal((value) => value + 1);
              openSection("plan");
            }}
          >
            <picture>
              <source media="(max-width: 800px)" srcSet="/brand-mark.svg?v=3" />
              <img src="/matrik-logo-dark.png?v=3" alt="" />
            </picture>
          </a>
          {visibleMemberships.length >= 2 && <HouseholdSwitcher memberships={visibleMemberships}
            activeHouseholdId={activeHouseholdId} onSelect={(householdId) => {
              localStorage.setItem(preferredHouseholdKey(status.accountId), householdId);
              window.location.reload();
            }} />}
          <button
            className="mobile-settings"
            aria-label={t("Inställningar")}
            onClick={() => openSettings()}
          >
            <NavIcon name="settings" />
          </button>
          <button type="button" className="topbar-logout" aria-label={t("Logga ut")} onClick={logout}>
            <LogOut aria-hidden="true" size={17} /> <span>{t("Logga ut")}</span>
          </button>
        </div>
        <div className="global-sync" aria-live="polite">
          {syncState.error ? (
            <button
              type="button"
              className="global-sync-error"
              aria-label={t("Synkroniseringsfel, visa detaljer")}
              onClick={toggleSyncDetails}
            >
              !
            </button>
          ) : !syncState.online ? (
            <button
              type="button"
              className="global-sync-offline"
              aria-label={t("Matrik arbetar offline, visa synkroniseringsstatus")}
              onClick={toggleSyncDetails}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M2 2l20 20M3 9a15 15 0 0 1 4-2M11 5a15 15 0 0 1 10 4M6 12a10 10 0 0 1 3-2M15 10a10 10 0 0 1 3 2M9 15a5 5 0 0 1 6 0M12 19h.01" />
              </svg>
            </button>
          ) : syncState.localPending && showPendingStatus ? (
            <button
              type="button"
              className="global-sync-pending"
              onClick={toggleSyncDetails}
              aria-label={`${syncState.localPending} ${t("lokala ändringar väntar, visa detaljer")}`}
            >
              {syncState.localPending}
            </button>
          ) : showSyncSpinner && !syncState.localPending ? (
            <button
              type="button"
              className="global-sync-idle"
              onClick={toggleSyncDetails}
              aria-label={t("Synkroniserar, visa detaljer")}
            >
              <span className="global-sync-spinner" />
            </button>
          ) : null}
          {showSyncDetails && (
            <div className="global-sync-details" role="status">
              <button
                type="button"
                className="global-sync-close"
                aria-label={t("Stäng synkroniseringsstatus")}
                onClick={toggleSyncDetails}
              >
                ×
              </button>
              <p>
                {syncState.online
                  ? t("Servern är tillgänglig.")
                  : t("Matrik arbetar offline.")}
              </p>
              <p>{t("Senast bekräftad synkronisering:")}{" "}
                {syncState.lastSuccess
                  ? new Intl.DateTimeFormat(language === "es" ? "es" : "sv-SE", {
                      dateStyle: "short",
                      timeStyle: "short",
                    }).format(new Date(syncState.lastSuccess))
                  : t("Ingen ännu")}
              </p>
              <p>{t("Lokala ändringar som väntar:")} {syncState.localPending}</p>
              {syncState.error && <p role="alert">{syncState.error}</p>}
              {syncConflict ? (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    if (window.history.state?.matrikSyncDetails) {
                      window.addEventListener(
                        "popstate",
                        () => openSection("plan"),
                        { once: true },
                      );
                      window.history.back();
                    } else {
                      setShowSyncDetails(false);
                      openSection("plan");
                    }
                  }}
                >{t("Visa och lös konflikt")}</button>
              ) : (
                (syncState.retryable ||
                  syncState.localPending > 0 ||
                  syncState.error) && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      toggleSyncDetails();
                      if (syncState.retryable) retrySync();
                      else window.dispatchEvent(new Event("matrik:retry-save"));
                    }}
                  >{t("Försök synkronisera")}</button>
                )
              )}
            </div>
          )}
        </div>
        {connectionToast && (
          <div className="connection-toast" role="status">
            {connectionToast}
          </div>
        )}
        <nav className="primary-nav" aria-label={t("Huvudnavigation")}>
          <button
            className={section === "plan" ? "active" : ""}
            aria-current={section === "plan" ? "page" : undefined}
            onClick={() => {
              setPlanRecipeRequest(null);
              setPlanOverviewSignal((value) => value + 1);
              openSection("plan");
            }}
          >
            <NavIcon name="calendar" />
            <span>{t("Planering")}</span>
          </button>
          <button
            className={section === "shopping" ? "active" : ""}
            aria-current={section === "shopping" ? "page" : undefined}
            onClick={() => openSection("shopping")}
          >
            <NavIcon name="cart" />
            <span>{t("Inköp")}</span>
          </button>
          <button
            className={["recipes", "recipe"].includes(section) ? "active" : ""}
            aria-current={
              ["recipes", "recipe"].includes(section) ? "page" : undefined
            }
            onClick={() => openSection("recipes")}
          >
            <NavIcon name="utensils" />
            <span>{t("Recept")}</span>
          </button>
        </nav>
        <div className="catalog-panel">
          <div className="list-header">
            <h2>
              {recipeTypeFilter === "Maträtt"
                ? t("Maträtter")
                : recipeTypeFilter === "Dessert"
                  ? t("Desserter")
                  : t("Recept")}{" "}
              <em>{recipes.length}</em>
            </h2>
          </div>
          <div className="recipe-search-row">
            <input
              className="search"
              aria-label={t("Sök recept")}
              placeholder={t("Sök namn eller kortnummer…")}
              value={search}
              onChange={(event) => {
                const value = event.target.value;
                setSearch(value);
                if (/^[MD]\d+$/i.test(value.trim())) {
                  setRecipeTypeFilter("Alla");
                }
              }}
            />
            {section === "recipes" && (
              <QrScanButton
                label={t("Skanna receptkort med QR-kamera")}
                onClick={openCatalogScanner}
              />
            )}
          </div>
          <select
            className="type-filter"
            aria-label={t("Filtrera recepttyp")}
            value={recipeTypeFilter}
            onChange={(event) => {
              setRecipeTypeFilter(event.target.value);
            }}
          >
            <option value="Maträtt">{t("Maträtter")}</option>
            <option value="Dessert">{t("Desserter")}</option>
            <option value="Alla">{t("Alla recept")}</option>
          </select>
          <div
            className="recipe-list"
            ref={recipeListRef}
            onScroll={(event) => {
              recipeListScrollRef.current = event.currentTarget.scrollTop;
            }}
          >
            {!recipes.length && (
              <p className="recipe-list-empty">
                {recipeTypeFilter === "Dessert"
                  ? t("Inga desserter importerade ännu.")
                  : t("Inga recept matchar filtret.")}
              </p>
            )}
            {recipes.map((r, index) => (
              <button
                key={r.id}
                data-recipe-id={r.id}
                className={`recipe-item ${selected === r.id && !showSettings && !showWeekPlan ? "active" : ""}`}
                onClick={() => {
                  if (section !== "admin") setRecipeReturnTo("recipes");
                  selectRecipe(r.id, section === "admin" ? "admin" : "recipe");
                }}
              >
                <div className="thumb">
                  {r.id.slice(-2)}
                  <RecipeThumbnail recipe={r} eager refresh={imageRefresh[r.id]} />
                </div>
                <div className="recipe-item-copy">
                  <strong>{recipeName(r)}</strong>
                  {recipeMatches[index].reason === "ingredient" && <small className="search-match-reason">{t("Ingrediens")}: {ingredientName(recipeMatches[index].ingredient)}</small>}
                  <span>
                    {recipeType(r) === "Dessert" ? (
                      <IceCreamBowl size={16} aria-hidden="true" />
                    ) : (
                      <Utensils size={16} aria-hidden="true" />
                    )}{" "}
                    <span className="sr-only">{t(recipeType(r))} </span>
                    {r.id}
                    {(() => {
                      const cost = recipeCost(
                        r,
                        r.servings || 4,
                        catalog.prices,
                        null,
                        catalog.priceMeasures,
                      );
                      return cost?.complete
                        ? ` · ${t("ca")} ${roundedKronor(cost.perPortion)} ${t("kr/portion")}`
                        : "";
                    })()}
                  </span>
                </div>
                <b>
                  <UiIcon name="right" size={20} />
                </b>
              </button>
            ))}
          </div>
        </div>
        {showCatalogScanner && section === "recipes" && (
          <div
            className="meal-scan-view catalog-scan-view"
            role="dialog"
            aria-modal="true"
            aria-label={t("Skanna receptkort")}
          >
            <header>
              <BackNavigation onClick={closeCatalogScanner}>{t("Till recept")}</BackNavigation>
              <strong>{t("Skanna receptkort")}</strong>
            </header>
            <p>{t("Visa kortets QR-kod för kameran. Receptet öppnas direkt.")}</p>
            <Suspense fallback={<p role="status">{t("Startar QR-läsaren…")}</p>}>
              <CardScanner
                accept={openScannedRecipe}
                successMessage={t("Öppnar receptet…")}
              />
            </Suspense>
          </div>
        )}
        <div className="sidebar-footer">
          <button
            className={`settings-link ${showSettings ? "active" : ""}`}
            aria-current={showSettings ? "page" : undefined}
            onClick={() => openSettings()}
          >
            <NavIcon name="settings" />{t("Inställningar")}</button>
          {status.systemAdmin && <button
            className={`settings-link ${section === "admin" ? "active" : ""}`}
            onClick={() => openSection("admin")}
          >{t("Administration")}</button>}
          {status.systemAdmin && !import.meta.env.DEV && <a
            className="settings-link environment-navigation-link"
            href={DEVELOPMENT_APP_URL}
            target="_blank"
            rel="noopener noreferrer"
          ><span aria-hidden="true">DEV</span>{t("Öppna Matrik DEV")}</a>}
        </div>
      </aside>
      <main className="main">
        <div hidden={!showWeekPlan}>
          {activeHouseholdId && <MealCalendar key={activeHouseholdId}
            recipes={catalog.recipes}
            prices={catalog.prices || {}}
            priceMeasures={catalog.priceMeasures}
            csrf={status.csrf}
            json={json}
            refreshRecipes={refreshPlanRecipes}
            onOpenPortionSettings={() => openSettings("standardportioner")}
            view={
              showWeekPlan
                ? section === "shopping"
                  ? "shopping"
                  : "calendar"
                : "inactive"
            }
            onViewChange={(view) =>
              openSection(view === "shopping" ? "shopping" : "plan")
            }
            recipeRequest={planRecipeRequest}
            onRecipeRequestConsumed={() => setPlanRecipeRequest(null)}
            overviewSignal={planOverviewSignal}
            onOpenRecipe={(entry) => {
              selectRecipe(entry.recipeId, "recipe", entry);
            }}
          />}
        </div>
        {showWeekPlan ? null : showSettings && settingsSection === "hushall" ? (
          <HouseholdSettings status={status} householdId={activeHouseholdId} onBack={() => window.history.state?.matrikSettings ? window.history.back() : openSettings("1")} />
        ) : showSettings && settingsSection === "konto" ? (
          <main className="household-settings">
            <SettingsHeading title={t("Mitt konto")} back={t("Inställningar")} onBack={() => window.history.state?.matrikSettings ? window.history.back() : openSettings("1")} />
            <AccountSettings status={status} showHeading={false} />
          </main>
        ) : showSettings ? (
          <Settings
            frontStyle={frontStyle}
            onFrontStyleChange={setFrontStyle}
            printProfile={printProfile}
            onPrintProfileChange={setPrintProfile}
            recipe={
              preview ||
              draft ||
              catalog.recipes.find((x) => x.id === "M007") ||
              catalog.recipes[0]
            }
            onBack={() => {
              if (window.history.state?.matrikSettings) window.history.back();
              else openSection(settingsReturnTo);
            }}
            backLabel={
              settingsReturnTo === "shopping"
                ? "Tillbaka till inköp"
                : settingsReturnTo === "plan"
                  ? "Tillbaka till planering"
                  : settingsReturnTo === "recipes"
                    ? "Tillbaka till recept"
                    : settingsReturnTo === "admin"
                      ? "Tillbaka till administrationen"
                      : "Tillbaka till rätten"
            }
            csrf={status.csrf}
            settingsSection={settingsSection}
            onAdmin={status.systemAdmin ? () => openAdminView("home", true) : undefined}
            onHousehold={() => openSettings("hushall")}
            onAccount={() => openSettings("konto")}
            language={language}
            onLanguageChange={changeLanguage}
            recipePreferences={preferences}
            onRecipePreferencesChange={saveRecipePreferences}
            installState={installState}
          />
        ) : section === "admin" && adminView !== "editor" ? (
          adminView === "cards" ? (
            <Settings
              mode="admin"
              frontStyle={frontStyle}
              onFrontStyleChange={setFrontStyle}
              printProfile={printProfile}
              onPrintProfileChange={setPrintProfile}
              recipe={preview || draft || catalog.recipes[0]}
              onBack={() => openAdminView("home")}
              backLabel="Administration"
              csrf={status.csrf}
            />
          ) : (
            <div className="admin-home">
              <SettingsHeading title={adminView === "quantity" ? t("Mängdprofiler") : adminView === "recipes" ? t("Receptadministration") : adminView === "prices" ? t("Ingredienser") : t("Administration")}
                back={adminView === "home" ? t("Inställningar") : t("Administration")}
                onBack={adminView === "home" ? () => window.history.state?.matrikAdminFromSettings ? window.history.back() : openSettings("1", { replace: true, preserveReturnTo: true }) : () => openAdminView("home")} />
              {adminView === "quantity" ? (
                <QuantityAdmin catalog={catalog} csrf={status.csrf} json={json} onSaved={quantity=>{
                  const data={...catalog,quantity};
                  setCatalogRequest(current=>({...current,data,generation:current.generation+1}));
                  void saveOfflineData("/api/catalog",data);
                }} />
              ) : adminView === "prices" ? (
                <IngredientPrices
                  ingredients={catalog.ingredientOptions}
                  recipes={catalog.recipes}
                  prices={catalog.prices || {}}
                  priceMeasures={catalog.priceMeasures || {}}
                  json={json}
                  csrf={status.csrf}
                  onSaved={(id, reference) => {
                    const nextData = {
                      ...catalog,
                      prices: { ...catalog.prices, [id]: reference },
                    };
                    setCatalogRequest((current) => ({
                      ...current,
                      data: nextData,
                      generation: current.generation + 1,
                    }));
                    void saveOfflineData("/api/catalog", nextData);
                  }}
                  onMeasureSaved={(id, measure) => {
                    const nextData = {
                      ...catalog,
                      priceMeasures: {
                        ...catalog.priceMeasures,
                        [id]: measure,
                      },
                    };
                    setCatalogRequest((current) => ({
                      ...current,
                      data: nextData,
                      generation: current.generation + 1,
                    }));
                    void saveOfflineData("/api/catalog", nextData);
                  }}
                  onOpenRecipe={(id) => selectRecipe(id)}
                />
              ) : adminView === "recipes" ? (
                <p>{t("Välj ett recept i listan för att öppna den fullständiga redigeraren. Sök och filtrera direkt i listan.")}</p>
              ) : (
                <div className="admin-home-grid">
                  <SettingsNavCard icon={Utensils} title={t("Receptadministration")} description={t("Sök, filtrera och redigera recept.")} onClick={() => openAdminView("recipes")} />
                  <SettingsNavCard icon={SettingsIcon} title={t("Kortdesign och tryck")} description={t("Framsidans utseende och tryckprofil.")} onClick={() => openAdminView("cards")} />
                  <SettingsNavCard icon={SettingsIcon} title={t("Mängdprofiler")} description={t("Granska och simulera mängdregler.")} onClick={() => openAdminView("quantity")} />
                  <SettingsNavCard icon={Carrot} title={t("Ingredienser")} description={t("Granska referenspriser och saknade omräkningar.")} onClick={() => openAdminView("prices")} />
                  <section className="paper">
                    <h2>{t("Google-synkronisering")}</h2>
                    <p>{t("Hämta aktuella recept och ingredienser från Google Sheets.")}</p>
                    <div className="admin-google-actions">
                      <a className="secondary" href="/auth/editorial/login">{t("Anslut redaktionellt Google-konto")}</a>
                      <button className="secondary" onClick={() => void syncGoogle()}>{t("↻ Synka från Google")}</button>
                    </div>
                  </section>
                  <section className="paper">
                    <h2>{t("Import och export")}</h2>
                    <p>{t("Kortbilder, proof-PDF och kortleksexport finns i respektive recepts redigerare.")}</p>
                    <button
                      className="secondary icon-action"
                      onClick={() => openAdminView("recipes")}
                    >{t("Välj recept")}<ArrowRight size={18} aria-hidden="true" />
                    </button>
                  </section>
                </div>
              )}
            </div>
          )
        ) : section === "recipes" || !draft ? (
          <RecipeLibrary recipes={recipes} matches={recipeMatches} catalog={catalog}
            view={mobileLayout ? preferences.mobileView : preferences.desktopView}
            onView={view => saveRecipePreferences({ [mobileLayout ? "mobileView" : "desktopView"]: view })}
            onOpen={id => selectRecipe(id)} />
        ) : section === "recipe" ? (
          <CookingRecipe key={`${activeHouseholdId || "none"}:${selected}`}
            prices={catalog.prices || {}}
            priceMeasures={catalog.priceMeasures}
            plannedMeal={
              ["plan", "shopping"].includes(recipeReturnTo) ? recipeMeal : null
            }
            contentLanguage={contentLanguage}
            recipePreferences={preferences}
            onContentLanguageChange={changeRecipeLanguage}
            recipe={
              catalog.recipes.find((item) => item.id === selected) || draft
            }
            json={json}
            csrf={status.csrf}
            onBack={() => {
              if (window.history.state?.matrikRecipe && window.history.state?.matrikFromLibrary) window.history.back();
              else openSection(recipeReturnTo);
            }}
            backLabel={["plan", "shopping"].includes(recipeReturnTo) ? "Tillbaka" : "Alla recept"}
            backToCatalog={ !["plan", "shopping"].includes(recipeReturnTo)}
            onPlan={(servings) => {
              setPlanRecipeRequest({
                servings,
                id: selected,
                type: recipeType(draft),
                date: new Date().toLocaleDateString("sv-SE"),
                token: Date.now(),
              });
              openSection("plan");
            }}
            onAdmin={status.systemAdmin ? () => selectRecipe(selected, "admin") : undefined}
            onSaveImageFocus={status.systemAdmin ? async (selection) => {
              const result = await json(`/api/recipes/${encodeURIComponent(selected)}/display`, {
                method: "PUT",
                headers: { "Content-Type": "application/json", "x-matrik-csrf": status.csrf },
                body: JSON.stringify(selection),
              });
              const data = { ...catalog, recipes: catalog.recipes.map((item) => item.id === selected ? { ...item, ...result.display } : item) };
              await saveCatalogSnapshot(data);
              warmRecipeImages(data.recipes);
              setCatalogRequest((current) => {
                const data = { ...current.data, recipes: current.data.recipes.map((item) => item.id === selected ? { ...item, ...result.display } : item) };
                return { ...current, data };
              });
            } : undefined}
          />
        ) : (
          <>
            <header className="topbar">
              <div>
                <BackNavigation onClick={() => openAdminView("recipes")}>{t("Receptadministration")}</BackNavigation>
                <p className="eyebrow">{t("Recept /")} {draft.id}</p>
                <h1>{draft.name || t("Namnlös rätt")}</h1>
              </div>
              <div className="top-actions">
                <label className="format-choice">{t("Kortformat")}<select
                    aria-label={t("Kortformat")}
                    value={printProfile.id}
                    onChange={(event) =>
                      setPrintProfile(
                        PRINT_PROFILES.find(
                          (item) => item.id === event.target.value,
                        ) || DEFAULT_PRINT_PROFILE,
                      )
                    }
                  >
                    <option value="mpc-poker">{t("Poker · 63 × 88 mm")}</option>
                    <option value="mpc-tarot">{t("Tarot · 69,85 × 120,65 mm")}</option>
                    {printProfile.id === "custom" && (
                      <option value="custom" disabled>{t("Egen profil")}</option>
                    )}
                  </select>
                </label>
                <span className="badge">{draft.status || "Utan status"}</span>
                <button className="primary" disabled={saving} onClick={save}>
                  {saving ? "Sparar…" : "Spara i Sheet"}
                </button>
              </div>
            </header>
            {message && (
              <div className="notice" role="status">
                {message}
              </div>
            )}
            {isArchived(draft) && (
              <div className="notice archived-notice" role="status">
                <strong>{t("Arkiverat recept.")}</strong>{t("Receptet visas inte i den vanliga bläddringen eller i nya måltidsplaner.")}</div>
            )}
            <div className="workspace">
              <div className="editor" ref={editorScrollRef}>
                <section className="paper">
                  <div className="section-head">
                    <div>
                      <p className="eyebrow">{t("Grunduppgifter")}</p>
                      <h3>{t("Om rätten")}</h3>
                    </div>
                    <span className="id-tag">{draft.id}</span>
                  </div>
                  <div className="grid two">
                    <Field
                      label="Namn"
                      value={draft.name}
                      onChange={(v) => edit("name", v)}
                    />
                    <Field
                      label="Kortnamn"
                      value={draft.shortName}
                      onChange={(v) => edit("shortName", v)}
                    />
                    <Field
                      label="Basportioner"
                      type="number"
                      value={draft.servings}
                      onChange={(v) => edit("servings", v)}
                    />
                    <Field
                      label="Status"
                      value={draft.status}
                      onChange={(v) => edit("status", v)}
                    />
                    <Field
                      label="Aktiv tid (min)"
                      value={draft.activeTime}
                      onChange={(v) => edit("activeTime", v)}
                    />
                    <Field
                      label="Total tid (min)"
                      value={draft.totalTime}
                      onChange={(v) => edit("totalTime", v)}
                    />
                  </div>
                  <PublicCardSetting key={draft.id} id={draft.id} csrf={status.csrf}
                    eligible={publicCardEligible(catalog.recipes.find(r => r.id === draft.id))} />
                  <Field
                    label="Taggar, separerade med kommatecken"
                    value={draft.tags.join(", ")}
                    onChange={(v) =>
                      edit(
                        "tags",
                        v
                          .split(",")
                          .map((x) => x.trim())
                          .filter(Boolean),
                      )
                    }
                  />
                  <Field
                    label={t("Fullständigt recept")}
                    value={draft.recipe}
                    onChange={(v) => edit("recipe", v)}
                    multiline
                    rows={7}
                  />
                  {catalog.schema.dishes.cardRecipe >= 0 && (
                    <Field
                      label={t("Kortrecept för baksidan")}
                      value={draft.cardRecipe}
                      onChange={(v) => edit("cardRecipe", v)}
                      multiline
                      rows={5}
                    />
                  )}
                </section>
                <IngredientEditor
                  lines={draft.ingredients}
                  options={catalog.ingredientOptions}
                  update={(v) => edit("ingredients", v)}
                  modesAvailable={[
                    "cardVisibility",
                    "quantityMode",
                    "purchaseMode",
                  ].every((key) => catalog.schema.links[key] >= 0)}
                  orderAvailable={catalog.schema.links.displayOrder >= 0}
                  canExcludeAvailable={catalog.schema.links.canExclude >= 0}
                />
                <QualityReview key={draft.id} recipe={draft} catalog={catalog}
                  onChange={entries => edit("qualityExceptions", entries)}
                  onSaveIngredient={async (id, entries, expected) => {
                    await json("/api/admin/ingredients/" + encodeURIComponent(id) + "/quality-exceptions", {
                      method: "PUT", headers: { "Content-Type": "application/json", "x-matrik-csrf": status.csrf },
                      body: JSON.stringify({ entries, expected }),
                    });
                    await refreshPlanRecipes();
                  }} />
                <PreparationEditor
                  preparations={draft.preparations}
                  options={catalog.preparationOptions || {}}
                  hasPreparations={draft.hasPreparations}
                  update={(v) => edit("preparations", v)}
                />
              </div>
              <div className="right" ref={rightScrollRef}>
                <Preview
                  recipe={
                    pendingRecipeId === draft.id &&
                    pendingVariantId &&
                    pendingImageData?.recipeId === draft.id &&
                    pendingImageData.variantId === pendingVariantId
                      ? {
                          ...(preview || draft),
                          imageDataUrl: pendingImageData.dataUrl,
                          imageCrop:
                            draft.imageVariants.find(
                              (variant) => variant.id === pendingVariantId,
                            ) &&
                            cropForProfile(
                              draft.imageVariants.find(
                                (variant) => variant.id === pendingVariantId,
                              ),
                              printProfile,
                            ),
                          imageWidth: draft.imageVariants.find(
                            (variant) => variant.id === pendingVariantId,
                          )?.width,
                          imageHeight: draft.imageVariants.find(
                            (variant) => variant.id === pendingVariantId,
                          )?.height,
                        }
                      : recipeForProfile(preview || draft, printProfile)
                  }
                  frontStyle={frontStyle}
                  printProfile={printProfile}
                  imageLoading={Boolean(
                    pendingRecipeId === draft.id &&
                    pendingVariantId &&
                    !pendingImageData,
                  )}
                  imageSaving={Boolean(
                    pendingRecipeId === draft.id &&
                    pendingVariantId &&
                    pendingImageData,
                  )}
                />
                <ImageVariants
                  key={draft.id}
                  recipe={recipeForProfile(draft, printProfile)}
                  profile={resolvePrintProfile(printProfile)}
                  onSelect={selectImageVariant}
                  onUpload={upload}
                  onCropChange={changeCrop}
                  onCropCommit={commitCrop}
                  busy={saving}
                  pendingVariantId={
                    pendingRecipeId === draft.id ? pendingVariantId : null
                  }
                  feedback={imageFeedback}
                />
                <WebImageFocus
                  key={draft.id}
                  recipe={draft}
                  onSave={async (focus) => {
                    const result = await json(
                      `/api/recipes/${encodeURIComponent(draft.id)}/display`,
                      {
                        method: "PUT",
                        headers: {
                          "Content-Type": "application/json",
                          "x-matrik-csrf": status.csrf,
                        },
                        body: JSON.stringify({ focus }),
                      },
                    );
                    await saveCatalogSnapshot({ ...catalog, recipes: catalog.recipes.map((item) => item.id === draft.id ? { ...item, ...result.display } : item) });
                    setDraft((current) =>
                      current?.id === draft.id
                        ? { ...current, ...result.display }
                        : current,
                    );
                    setPreview((current) =>
                      current?.id === draft.id
                        ? { ...current, ...result.display }
                        : current,
                    );
                    setCatalogRequest((current) => ({
                      ...current,
                      data: {
                        ...current.data,
                        recipes: current.data.recipes.map((recipe) =>
                          recipe.id === draft.id
                            ? { ...recipe, ...result.display }
                            : recipe,
                        ),
                      },
                    }));
                  }}
                />
                <div className="export-panel">
                  <p className="eyebrow">{t("Exportera vid behov")}</p>
                  <h3>{t("Tryckfiler")}</h3>
                  <p>
                    {resolvePrintProfile(printProfile).name}{t(": PNG i")}{" "}
                    {resolvePrintProfile(printProfile).dpi} {t("ppi export,")}{" "}
                    {resolvePrintProfile(printProfile).widthPx} ×{" "}
                    {resolvePrintProfile(printProfile).heightPx}{t("px inklusive utfall. PDF i faktisk storlek på A4.")}</p>
                  <div className="export-buttons">
                    <button
                      disabled={Boolean(pendingVariantId)}
                      onClick={() => exportFile("/api/export/png/front")}
                    >{t("↓ Framsida PNG")}</button>
                    <button onClick={() => exportFile("/api/export/png/back")}>{t("↓ Baksida PNG")}</button>
                    <button onClick={() => exportFile("/api/export/proof")}>{t("↓ A4 proof PDF")}</button>
                    <button
                      onClick={exportDeck}
                      disabled={
                        deckJob?.status === "running" ||
                        !PRINT_PROFILES.some(
                          (item) => item.id === printProfile.id,
                        )
                      }
                    >{t("↓ Hela kortleken (")}{printProfile.id === "mpc-tarot" ? "Tarot" : "Poker"})
                    </button>
                  </div>
                  {deckJob?.status === "running" && (
                    <p role="status">{t("Exporterar")}{deckJob.format}: {deckJob.progress}
                    </p>
                  )}
                  {deckJob?.status === "error" && (
                    <p className="notice" role="alert">{t("Kortleksexport misslyckades:")}{deckJob.error}
                    </p>
                  )}
                  {deckJob?.status === "done" && (
                    <p role="status">{t("Kortleken är klar:")}{" "}
                      <a href={`/api/export/deck/${deckJob.id}/zip`}>{t("Hämta ZIP")}</a>{t(". Sparad privat i")}{deckJob.out}.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error)
      return (
        <main
          style={{ margin: "15vh auto", padding: "2rem", maxWidth: "36rem" }}
        >
          <h1>{t("Matrik kunde inte visa sidan")}</h1>
          <p>{this.state.error.message}</p>
          <button type="button" onClick={() => window.location.reload()}>{t("Ladda om sidan")}</button>
        </main>
      );
    return this.props.children;
  }
}

void registerOfflineWorker();
createRoot(document.getElementById("root")).render(
  <AppErrorBoundary>
    <PublicNavigation>
      <App />
      {import.meta.env.DEV && <DevTools />}
    </PublicNavigation>
  </AppErrorBoundary>,
);
