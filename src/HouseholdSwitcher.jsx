import { t } from "./language.jsx";
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, House, X } from "lucide-react";
import DismissibleDetails from "./DismissibleDetails.jsx";

export default function HouseholdSwitcher({
  memberships,
  activeHouseholdId,
  onSelect,
}) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const closeRef = useRef(null);
  const current = memberships.find(
    (item) => item.householdId === activeHouseholdId,
  );

  useEffect(() => {
    if (!sheetOpen) return;
    closeRef.current?.focus();
    const onBack = () => setSheetOpen(false);
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, [sheetOpen]);

  function closeSheet() {
    if (window.history.state?.matrikHouseholdSheet) window.history.back();
    setSheetOpen(false);
  }

  function openSheet() {
    window.history.pushState(
      { ...window.history.state, matrikHouseholdSheet: true },
      "",
      window.location.href,
    );
    setSheetOpen(true);
  }

  function select(item) {
    if (sheetOpen) closeSheet();
    onSelect(item.householdId);
  }

  return (
    <>
      <DismissibleDetails className="household-switcher">
        <summary
          aria-label={`${t("Aktivt hushåll:")} ${current?.name || t("Välj hushåll")}`}
          onClick={(event) => {
            if (window.matchMedia("(max-width: 800px)").matches) {
              event.preventDefault();
              if (sheetOpen) closeSheet();
              else openSheet();
            }
          }}
        >
          <House size={20} aria-hidden="true" />
          <span title={current?.name}>{current?.name || t("Välj hushåll")}</span>
          <ChevronDown size={17} aria-hidden="true" />
        </summary>
        <div className="household-switcher-menu">
          {memberships.map((item) => (
            <button
              type="button"
              key={item.householdId}
              title={item.name}
              aria-current={
                item.householdId === activeHouseholdId ? "true" : undefined
              }
              onClick={(event) => {
                event.currentTarget.closest("details").open = false;
                select(item);
              }}
            >
              {item.name}
            </button>
          ))}
        </div>
      </DismissibleDetails>
      {sheetOpen &&
        createPortal(
          <div
            className="household-sheet-backdrop"
            onClick={(event) => {
              if (event.target === event.currentTarget) {
                event.preventDefault();
                event.stopPropagation();
                closeSheet();
              }
            }}
          >
            <section
              className="household-sheet"
              role="dialog"
              aria-modal="true"
              aria-labelledby="household-sheet-title"
              onKeyDown={(event) => {
                if (event.key === "Escape") closeSheet();
              }}
            >
              <header>
                <h2 id="household-sheet-title">{t("Byt hushåll")}</h2>
                <button
                  ref={closeRef}
                  type="button"
                  aria-label={t("Stäng")}
                  onClick={closeSheet}
                >
                  <X size={22} />
                </button>
              </header>
              <div className="household-sheet-list">
                {memberships.map((item) => (
                  <button
                    type="button"
                    key={item.householdId}
                    aria-current={
                      item.householdId === activeHouseholdId
                        ? "true"
                        : undefined
                    }
                    title={item.name}
                    onClick={() => select(item)}
                  >
                    <span>{item.name}</span>
                    {item.householdId === activeHouseholdId && (
                      <Check size={22} aria-label={t("Aktuellt hushåll")} />
                    )}
                  </button>
                ))}
              </div>
            </section>
          </div>,
          document.body,
        )}
    </>
  );
}
