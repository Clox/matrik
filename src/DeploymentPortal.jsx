import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import DeploymentControl from "./DeploymentControl.jsx";

export default function DeploymentPortal() {
  const [session, setSession] = useState(null);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch("/api/status", { credentials: "same-origin", cache: "no-store" });
        const value = response.ok ? await response.json() : null;
        if (active) setSession(value);
      } catch {
        if (active) setSession(null);
      }
    };
    refresh();
    const timer = window.setInterval(refresh, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  const host = document.getElementById("matrik-deploy-root");
  if (!session?.authenticated || !session.systemAdmin || !host) return null;
  return createPortal(<DeploymentControl csrf={session.csrf} />, host);
}
