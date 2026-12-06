import React from "react";
import { QrCode } from "lucide-react";

export default function QrScanButton({ onClick, label }) {
  return (
    <button
      type="button"
      className="qr-scan-button"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <QrCode strokeWidth={2} aria-hidden="true" />
    </button>
  );
}
