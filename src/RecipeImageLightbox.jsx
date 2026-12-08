import React, { useEffect } from "react";
import { X } from "lucide-react";
import { t } from "./language.jsx";

export default function RecipeImageLightbox({ image, onClose }) {
  useEffect(() => {
    if (!image) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [image, onClose]);
  if (!image) return null;
  return (
    <div
      className="recipe-image-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={`Bild: ${image.name}`}
      onClick={onClose}
    >
      <button
        type="button"
        className="recipe-image-lightbox-close"
        onClick={(event) => { event.stopPropagation(); onClose(); }}
      aria-label={t("Stäng bild")}
      >
        <X size={22} aria-hidden="true" />
      </button>
      <img
        src={image.src}
        alt={image.name}
        onClick={(event) => event.stopPropagation()}
      />
      <span className="recipe-image-lightbox-name">{image.name}</span>
    </div>
  );
}
