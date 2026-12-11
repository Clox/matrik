import React, { useEffect, useRef } from "react";

export default function DismissibleDetails({ children, ...props }) {
  const root = useRef(null);

  useEffect(() => {
    const dismiss = (event) => {
      const details = root.current;
      if (!details?.open) return;
      if (event.type === "pointerdown" && details.contains(event.target)) return;
      if (event.type === "keydown") {
        if (event.key !== "Escape") return;
        event.preventDefault();
        details.querySelector("summary")?.focus();
      }
      details.open = false;
    };

    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", dismiss);
    window.addEventListener("popstate", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", dismiss);
      window.removeEventListener("popstate", dismiss);
    };
  }, []);

  return <details ref={root} {...props}>{children}</details>;
}
