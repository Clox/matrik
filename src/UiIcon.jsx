import React from "react";

export default function UiIcon({ name, size = 18 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {name === "check" ? (
        <path d="m4 12 5 5L20 6" />
      ) : name === "close" ? (
        <path d="M18 6 6 18M6 6l12 12" />
      ) : name === "down" ? (
        <path d="m6 9 6 6 6-6" />
      ) : (
        <path d="m9 6 6 6-6 6" />
      )}
    </svg>
  );
}
