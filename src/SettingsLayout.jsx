import React from "react";
import { ChevronRight } from "lucide-react";
import BackNavigation from "./BackNavigation.jsx";

export function SettingsHeading({ title, back, onBack }) {
  return <header className="settings-heading settings-page-heading">
    <BackNavigation onClick={onBack}>{back}</BackNavigation>
    <h1>{title}</h1>
  </header>;
}

export function SettingsNavCard({ icon: Icon, title, description, onClick }) {
  return <button type="button" className="paper settings-card settings-nav-card" onClick={onClick}>
    <Icon size={25} aria-hidden="true" />
    <span><strong>{title}</strong>{description && <small>{description}</small>}</span>
    <ChevronRight size={22} aria-hidden="true" />
  </button>;
}
