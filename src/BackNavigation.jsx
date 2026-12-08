import React from "react";
import { ArrowLeft } from "lucide-react";

export default function BackNavigation({ children, className = "", ...props }) {
  return (
    <button
      type="button"
      className={`back-navigation ${className}`.trim()}
      {...props}
    >
      <ArrowLeft size={18} strokeWidth={2.25} aria-hidden="true" />
      <span>{children}</span>
    </button>
  );
}
