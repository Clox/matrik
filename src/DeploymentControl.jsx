import React, { useCallback, useEffect, useState } from "react";

const shortRevision = (value) => value ? value.slice(0, 8) : "—";

function duration(value) {
  if (!Number.isFinite(value) || value < 0) return "—";
  if (value < 1000) return `${value} ms`;
  const seconds = Math.round(value / 1000);
  if (seconds < 60) return `${seconds} s`;
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

async function responseJson(response) {
  const value = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(value.error || `Servern svarade ${response.status}.`);
  return value;
}

function Detail({ label, value }) {
  if (value === undefined || value === null || value === "") return null;
  return <div className="matrik-deploy-detail"><dt>{label}</dt><dd>{String(value)}</dd></div>;
}

export default function DeploymentControl({ csrf, preview = false, previewState = null }) {
  const [data, setData] = useState(preview ? previewState : null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [request, setRequest] = useState(null);
  const job = data?.job || (preview ? data?.previewJob : null);
  const jobActive = job?.status === "running" || job?.status === "queued";
  const canRequest = preview ? Boolean(previewState?.canRequest ?? previewState?.canDeploy) : Boolean(data?.canRequest);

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
  const stateLabel = jobActive
    ? `${job.currentStep || "Driftsätter"} · ${duration(elapsed)}`
    : job?.status === "completed"
      ? `Senast klar · ${duration(job.result?.totalMs)}`
      : job?.status === "failed"
        ? `Misslyckades · ${job.error || "öppna detaljer"}`
        : canRequest
          ? "Redo"
          : "Blockerad";

  const start = async () => {
    setMessage("");
    setError("");
    if (preview) {
      setMessage("Förhandsvisning · ingen produktionsåtgärd startades.");
      return;
    }
    try {
      const result = await responseJson(await fetch("/api/deployment/jobs", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json", "x-matrik-csrf": csrf },
        body: JSON.stringify({ target: data?.target }),
      }));
      setRequest(result);
      setMessage("Begäran skickad. Oscar godkänner exakt revisionen i driftportalen.");
      refresh();
    } catch (issue) {
      setError(issue.message || "Driftsättningsbegäran kunde inte skickas.");
      refresh();
    }
  };

  if (!data && !error) return <div className="matrik-deploy-control" aria-live="polite">DEV · kontrollerar driftsättning</div>;

  const prodRevision = data?.production?.revision;
  const feedback = job?.status === "completed"
    ? `Driftsatt ${shortRevision(job.result?.to)}`
    : job?.status === "failed"
      ? `${job.error || "Driftsättningen misslyckades."}${job.steps?.some((step) => step.name === "automatic-code-rollback" && step.state === "completed") ? " · tidigare kod återställd" : ""}`
      : message || error;

  return <div className="matrik-deploy-control" role="group" aria-label="Produktionssättning">
    <span className={`matrik-deploy-state ${jobActive ? "is-running" : canRequest ? "is-ready" : "is-blocked"}`} aria-live="polite">
      PROD #{shortRevision(prodRevision)} · {stateLabel}
    </span>
    <button type="button" className="matrik-deploy-button" disabled={jobActive || !canRequest} title={blockers[0] || "Skapa en tidsbegränsad begäran; produktion kräver därefter Oscars signerade godkännande."} onClick={start}>
      {jobActive ? "Pågår" : "Driftsätt"}
    </button>
    {request?.approvalUrl && <a className="matrik-deploy-feedback" href={request.approvalUrl} target="_blank" rel="noopener noreferrer">
      Öppna driftportalen · #{shortRevision(request.revision)}
    </a>}
    {feedback && <span className={`matrik-deploy-feedback ${error || job?.status === "failed" ? "is-error" : ""}`} role={error || job?.status === "failed" ? "alert" : "status"}>
      {feedback}
    </span>}
    {jobActive && <span className="matrik-deploy-progress" role="status">{stateLabel}</span>}
    <details className="matrik-deploy-details">
      <summary>Driftdetaljer</summary>
      <dl>
        <Detail label="Git-revision" value={data?.target} />
        <Detail label="Produktion" value={prodRevision} />
        <Detail label="Verifierad byggartefakt SHA-256" value={data?.verification?.artifactSha256} />
        <Detail label="Källträd SHA-256" value={data?.verification?.sourceTreeSha256} />
        <Detail label="Verifiering" value={data?.verification?.valid ? `Godkänd · ${data.verification.verifiedAt || ""}` : "Saknas eller blockerad"} />
        <Detail label="Tester" value={data?.verification?.tests?.result} />
        <Detail label="Backupverktyg" value={data?.verification?.backupTests?.result} />
        <Detail label="Bygge" value={data?.verification?.build?.result} />
        <Detail label="Risk" value={data?.risk?.level} />
        <Detail label="Migreringar" value={data?.migrations?.length ? data.migrations.join(", ") : "Inga"} />
        <Detail label="Backupstatus" value={data?.backup?.ok ? "OK" : (data?.backup?.problems || []).join(" ") || "Blockerad"} />
        <Detail label="Diskutrymme" value={data?.disk?.ok ? "OK" : (data?.disk?.problems || []).join(" ") || "Blockerat"} />
        <Detail label="Begäran" value={request?.id} />
        <Detail label="Driftsättningsstatus" value={job?.status} />
        <Detail label="Senaste fel" value={job?.error} />
      </dl>
      {blockers.length > 0 && <div><strong>Blockeringar</strong><ul>{blockers.map((item) => <li key={item}>{item}</li>)}</ul></div>}
      {job?.steps?.length > 0 && <div><strong>Moment</strong><ul>{job.steps.map((step, index) => <li key={`${step.name}-${index}`}>
        {step.name}: {step.state}{Number.isFinite(step.elapsedMs) ? ` · ${duration(step.elapsedMs)}` : ""}{step.message ? ` · ${step.message}` : ""}
      </li>)}</ul></div>}
    </details>
  </div>;
}
