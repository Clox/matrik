import React, { useCallback, useEffect, useMemo, useState } from "react";
import MatrikDialog from "./MatrikDialog.jsx";

const shortRevision = (value) => value ? value.slice(0, 8) : "—";

function duration(value) {
  if (!Number.isFinite(value) || value < 0) return "—";
  if (value < 1000) return `${value} ms`;
  const seconds = Math.round(value / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes} min ${seconds % 60} s`;
}

async function responseJson(response) {
  const value = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(value.error || `Servern svarade ${response.status}.`);
  return value;
}

export default function DeploymentControl({ csrf, preview = false, previewState = null, previewView = "button" }) {
  const [data, setData] = useState(preview ? previewState : null);
  const [dialogOpen, setDialogOpen] = useState(preview && previewView === "confirm");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const job = data?.job || (preview ? data?.previewJob : null);
  const jobActive = job?.status === "running" || job?.status === "queued";

  const refresh = useCallback(async () => {
    if (preview) return;
    try {
      const current = await responseJson(await fetch("/api/deployment/status", {
        credentials: "same-origin",
        cache: "no-store",
      }));
      setData(current);
      setError("");
    } catch (issue) {
      setError(issue.message || "Driftsättningsstatusen kunde inte hämtas.");
    }
  }, [preview]);

  useEffect(() => {
    if (preview) return undefined;
    refresh();
    const timer = window.setInterval(refresh, jobActive ? 1500 : 15000);
    return () => window.clearInterval(timer);
  }, [preview, refresh, jobActive]);

  useEffect(() => {
    if (!jobActive || !job?.startedAt) return undefined;
    const update = () => setElapsed(Date.now() - Date.parse(job.startedAt));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [jobActive, job?.startedAt]);

  const blockers = data?.blockers || [];
  const firstBlocker = blockers[0] || "";
  const stateLabel = jobActive
    ? `Pågår · ${job.currentStep || "Förbereder"} · ${duration(elapsed)}`
    : job?.status === "completed"
      ? `Klar · ${duration(job.result?.totalMs)}`
      : job?.status === "failed"
        ? `Misslyckades · ${job.error || "Kontrollera status"}`
        : data?.canDeploy
          ? "Kan driftsättas"
          : `Blockerad · ${firstBlocker || error || "Status kontrolleras"}`;

  const openDialog = () => {
    if (!jobActive && (preview || data?.canDeploy)) setDialogOpen(true);
  };

  const start = async () => {
    setDialogOpen(false);
    setMessage("");
    setError("");
    if (preview) {
      setMessage("Förhandsvisning · ingen produktionsåtgärd startades.");
      setData((current) => ({ ...current, job: previewState?.previewJob || current.job }));
      return;
    }
    try {
      const result = await responseJson(await fetch("/api/deployment/jobs", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json", "x-matrik-csrf": csrf },
        body: JSON.stringify({
          target: data.target,
          confirmedTarget: data.target,
          requestId: crypto.randomUUID(),
        }),
      }));
      setData((current) => ({ ...current, job: result }));
      setMessage("Driftsättningen fortsätter på Lenovard även om webbläsaren stängs.");
      refresh();
    } catch (issue) {
      setError(issue.message || "Driftsättningen kunde inte starta.");
      refresh();
    }
  };

  const resultLine = useMemo(() => {
    if (job?.status === "completed") {
      return `Föregående ${shortRevision(job.result?.from)} → aktiv ${shortRevision(job.result?.to)} · tekniska kontroller godkända`;
    }
    if (job?.status === "failed") {
      const rollback = job.steps?.some((step) => step.name === "automatic-code-rollback" && step.state === "completed");
      return `${job.error || "Driftsättningen misslyckades."}${rollback ? " · tidigare kod återställd" : ""}`;
    }
    return "";
  }, [job]);

  if (!data && !error) return <div className="matrik-deploy-control" aria-live="polite">Hämtar PROD-status…</div>;

  const prodRevision = data?.production?.revision;
  const verificationLabel = data?.verification?.valid
    ? "Test & bygge godkända"
    : "Verifieringsunderlag saknas";
  const backupLabel = data?.backup?.ok ? "Backup OK" : "Backup blockerar";
  const diskLabel = data?.disk?.ok ? "Disk OK" : "Disk blockerar";
  const confirmation = preview
    ? "Detta är en förhandsvisning. Ingen produktionsåtgärd kan starta här."
    : `Bekräfta exakt revision ${data?.target}. Produktion kör ${prodRevision}. Risknivå: ${data?.risk?.level === "extended" ? "utökade skyddskontroller" : "normal"}. ${backupLabel}.`;
  const title = [
    `Redo #${shortRevision(data?.target)}`,
    `PROD #${shortRevision(prodRevision)}`,
    verificationLabel,
    `Risk: ${data?.risk?.level === "extended" ? "utökad" : "normal"}`,
    backupLabel,
    diskLabel,
    `Driftsättning: ${stateLabel}`,
  ].filter(Boolean).join(" · ");

  return <div className="matrik-deploy-control" role="group" aria-label="Produktionssättning">
    <span className="matrik-deploy-summary" title={title} aria-live="polite">
      <span className="matrik-deploy-revisions">Redo <code>{shortRevision(data?.target)}</code> · PROD <code>{shortRevision(prodRevision)}</code></span>
      <span className="matrik-deploy-checks">{verificationLabel} · {backupLabel} · {diskLabel} · Risk {data?.risk?.level === "extended" ? "utökad" : "normal"}</span>
      <span className={`matrik-deploy-state ${jobActive ? "is-running" : data?.canDeploy || preview ? "is-ready" : "is-blocked"}`}>
        {preview && jobActive ? stateLabel : preview ? "Förhandsvisning" : stateLabel}
      </span>
    </span>
    <button type="button" className="matrik-deploy-button" disabled={jobActive || (!preview && !data?.canDeploy)} title={blockers.join(" ") || "Driftsätt vald revision"} onClick={openDialog}>
      {jobActive ? "Pågår" : "Driftsätt"}
    </button>
    {(message || error || resultLine) && <span className={`matrik-deploy-feedback ${error || job?.status === "failed" ? "is-error" : ""}`} role={error || job?.status === "failed" ? "alert" : "status"}>
      {error || resultLine || message}
    </span>}
    {jobActive && <span className="matrik-deploy-progress" role="status">
      {job.steps?.filter((step) => step.state === "completed").map((step) => step.name).join(" · ")}
      {job.elapsedMs != null ? ` · ${duration(elapsed || job.elapsedMs)}` : ""}
    </span>}
    {dialogOpen && <MatrikDialog
      title="Driftsätt Matrik"
      confirmLabel={preview ? "Visa förhandsgranskning" : "Starta driftsättningen"}
      inputLabel={`Skriv ${data?.target?.slice(-8)} för att bekräfta`}
      matchValue={data?.target?.slice(-8)}
      onConfirm={start}
      onCancel={() => setDialogOpen(false)}
    >
      <p>{confirmation}</p>
      <p><strong>Målrevision</strong><br /><code>{data?.target}</code></p>
      <p><strong>Aktuell produktion</strong><br /><code>{prodRevision}</code></p>
      <p><strong>Kontroller</strong><br />{verificationLabel} · {backupLabel} · {diskLabel}</p>
      {data?.risk?.level === "extended" && <p>Utökad backup och återställningskontroll genomförs före kodbytet.</p>}
    </MatrikDialog>}
  </div>;
}
