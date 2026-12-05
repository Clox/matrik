import React from "react";

export default function QrScanButton({ onClick, label }) {
  return (
    <button
      type="button"
      className="qr-scan-button"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3" />
        <rect x="7" y="7" width="4" height="4" rx=".4" />
        <rect x="14" y="7" width="3" height="3" rx=".4" />
        <rect x="7" y="14" width="3" height="3" rx=".4" />
        <path d="M14 14h3m-3 3h3m-1-3v3" />
      </svg>
    </button>
  );
}
