import React, { useEffect, useRef, useState } from "react";
import { t } from "./language.jsx";

const ownKey = (accountId) => `matrik.invites.${accountId}`;
const seenKey = (accountId) => `matrik.invites.seen.${accountId}`;

export function signalInvitationsChanged(accountId) {
  localStorage.setItem(ownKey(accountId), String(Date.now()));
  window.dispatchEvent(new Event("matrik:invites-changed"));
}

export default function InvitationMonitor({ accountId, inHouseholdView }) {
  const [notices, setNotices] = useState([]);
  const [current, setCurrent] = useState(null);
  const openCount = useRef(0);
  const failures = useRef(0);
  const timer = useRef(null);
  const householdView = useRef(inHouseholdView);
  householdView.current = inHouseholdView;

  useEffect(() => {
    if (!current && notices.length) { setCurrent(notices[0]); setNotices((items) => items.slice(1)); }
  }, [notices, current]);
  useEffect(() => {
    if (!current) return;
    const timeout = setTimeout(() => setCurrent(null), 6500);
    return () => clearTimeout(timeout);
  }, [current]);

  useEffect(() => {
    let active = true;
    let inFlight = false;
    openCount.current = 0;
    failures.current = 0;
    setCurrent(null); setNotices([]);
    const canCheck = () => document.visibilityState === "visible" && document.hasFocus() && navigator.onLine;
    const schedule = () => {
      clearTimeout(timer.current);
      if (!active || !openCount.current || !canCheck()) return;
      const interval = householdView.current ? 5000 : 10000;
      timer.current = setTimeout(check, Math.min(120000, interval * 2 ** failures.current));
    };
    const record = async (item) => {
      const work = () => {
        const seen = JSON.parse(localStorage.getItem(seenKey(accountId)) || "[]");
        if (seen.includes(item.id)) return false;
        localStorage.setItem(seenKey(accountId), JSON.stringify([...seen, item.id].slice(-150)));
        return true;
      };
      const fresh = navigator.locks?.request
        ? await navigator.locks.request(`matrik-invites-${accountId}`, work)
        : work();
      if (fresh && active) setNotices((items) => [...items, item]);
      return fresh;
    };
    async function check(force = false) {
      if (!active || inFlight || !canCheck() || (!force && !openCount.current)) return;
      inFlight = true;
      try {
        const response = await fetch("/api/invitations/outgoing", { cache: "no-store" });
        if (response.status === 401) {
          openCount.current = 0;
          if (active) window.dispatchEvent(new Event("matrik:auth-required"));
          return;
        }
        if (!response.ok) throw new Error(String(response.status));
        const result = await response.json();
        if (!active) return;
        if (result.accountId !== accountId) { window.location.reload(); return; }
        const priorOpen = openCount.current;
        openCount.current = result.open;
        failures.current = 0;
        const key = seenKey(accountId);
        let fresh = 0;
        if (localStorage.getItem(key) === null) {
          localStorage.setItem(key, JSON.stringify(result.accepted.map((item) => item.id).slice(-150)));
        } else {
          for (const item of result.accepted) if (await record(item)) fresh++;
        }
        if (priorOpen !== result.open || fresh)
          window.dispatchEvent(new CustomEvent("matrik:invites-updated", { detail: { householdIds: result.accepted.map((item) => item.householdId) } }));
      } catch { failures.current = Math.min(failures.current + 1, 5); }
      finally { inFlight = false; schedule(); }
    }
    const immediate = () => { void check(true); };
    const changed = () => void check(true);
    const storage = (event) => { if (event.key === ownKey(accountId)) changed(); };
    window.addEventListener("focus", immediate);
    window.addEventListener("online", immediate);
    window.addEventListener("matrik:invites-changed", changed);
    window.addEventListener("storage", storage);
    document.addEventListener("visibilitychange", immediate);
    void check(true);
    return () => {
      active = false; clearTimeout(timer.current);
      window.removeEventListener("focus", immediate);
      window.removeEventListener("online", immediate);
      window.removeEventListener("matrik:invites-changed", changed);
      window.removeEventListener("storage", storage);
      document.removeEventListener("visibilitychange", immediate);
    };
  }, [accountId]);
  useEffect(() => {
    if (!openCount.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => window.dispatchEvent(new Event("matrik:invites-changed")), inHouseholdView ? 5000 : 10000);
  }, [inHouseholdView]);
  return current && <div className="invitation-toast" role="status" aria-live="polite">
    {t("{member} har gått med i {household}.").replace("{member}", current.memberName || t("En medlem")).replace("{household}", current.householdName)}
    <button type="button" aria-label={t("Stäng")} onClick={() => setCurrent(null)}>×</button>
  </div>;
}
