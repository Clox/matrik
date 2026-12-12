import React from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import DeploymentControl from "../../src/DeploymentControl.jsx";
import "../../src/style.css";

const now = Date.now();
const view = new URLSearchParams(location.search).get("view") || "button";
const previewState = {
  target: "5bd6382d3006fb46da4d309d2aa7763316e81b4a",
  production: { revision: "fb306f5ed5c16dfd59a776909ce0c334895100e9" },
  verification: { valid: true },
  risk: { level: "normal", reasons: [] },
  backup: { ok: true },
  disk: { ok: true },
  canRequest: true,
  blockers: [],
};
if (view === "status") previewState.previewJob = {
    id: "00000000-0000-4000-8000-000000000078",
    status: "running",
    target: "5bd6382d3006fb46da4d309d2aa7763316e81b4a",
    currentStep: "Hälsokontroll",
    startedAt: new Date(now - 14_000).toISOString(),
    elapsedMs: 14_000,
    steps: [
      { name: "Kontrollera revision", state: "completed" },
      { name: "Installera kod", state: "completed" },
    ],
  };
if (view === "success") previewState.previewJob = {
  id: "00000000-0000-4000-8000-000000000079",
  status: "completed",
  target: previewState.target,
  startedAt: new Date(now - 31_000).toISOString(),
  elapsedMs: 31_000,
  result: { from: previewState.production.revision, to: previewState.target, totalMs: 31_000 },
  steps: [
    { name: "Kontrollera signerad attestering", state: "completed" },
    { name: "Installera verifierad byggartefakt", state: "completed" },
    { name: "Hälsokontroll", state: "completed" },
  ],
};
if (view === "blocked") {
  previewState.canRequest = false;
  previewState.blockers = ["Separat driftauktoritet saknas på den här datorn."];
  previewState.previewJob = {
    id: "00000000-0000-4000-8000-000000000080",
    status: "failed",
    target: previewState.target,
    error: "Attesteringen saknar betrodd verifierarsignatur.",
    steps: [],
  };
}

createRoot(document.getElementById("deployment-preview")).render(createPortal(
  <DeploymentControl preview previewState={previewState} previewView={view} />,
  document.getElementById("matrik-deploy-root"),
));
