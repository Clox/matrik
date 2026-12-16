import React, { useEffect, useRef, useState } from "react";

const publicPaths = new Set(["/om/", "/integritet/", "/es/om/", "/es/integritet/"]);
const stateKey = "matrikPublicNavigation";

function currentPage() {
  const state = history.state?.[stateKey];
  return state && publicPaths.has(location.pathname) ? { ...state, path: location.pathname } : null;
}

// Keep the application mounted while the independently accessible public page
// is displayed. The frame isolates the public stylesheet and its document.
export default function PublicNavigation({ children }) {
  const [page, setPage] = useState(currentPage);
  const frame = useRef(null);
  const firstPath = useRef(null);
  const previousFocus = useRef(null);
  const scroll = useRef(0);
  const wasPublic = useRef(false);

  function open(path) {
    if (!publicPaths.has(path)) return;
    const current = currentPage();
    if (current?.path === path) return;
    if (!current) {
      previousFocus.current = document.activeElement;
      scroll.current = window.scrollY;
      firstPath.current = path;
    }
    const state = { depth: (current?.depth || 0) + 1 };
    history.pushState({ [stateKey]: state }, "", path);
    setPage({ ...state, path });
  }

  useEffect(() => {
    const pop = () => setPage(currentPage());
    const click = event => {
      const link = event.target.closest?.("a[href]");
      if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target || link.hasAttribute("download")) return;
      const url = new URL(link.href, location.href);
      if (url.origin !== location.origin || url.search || url.hash || !publicPaths.has(url.pathname)) return;
      event.preventDefault(); open(url.pathname);
    };
    const message = event => {
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow || event.data?.type !== "matrik:public-navigation") return;
      const path = event.data.path;
      if (["sv", "es"].includes(event.data.language))
        window.dispatchEvent(new CustomEvent("matrik:public-language", { detail: event.data.language }));
      if (path === "/") {
        const current = currentPage();
        if (current) history.go(-current.depth);
      } else if (publicPaths.has(path)) open(path);
    };
    window.addEventListener("popstate", pop);
    document.addEventListener("click", click);
    window.addEventListener("message", message);
    return () => {
      window.removeEventListener("popstate", pop);
      document.removeEventListener("click", click);
      window.removeEventListener("message", message);
    };
  }, []);

  useEffect(() => {
    if (page) {
      wasPublic.current = true;
      if (!firstPath.current) firstPath.current = page.path;
      const win = frame.current?.contentWindow;
      try {
        if (win && win.location.pathname !== page.path && win.location.href !== "about:blank")
          win.location.replace(page.path);
      } catch { /* The frame only hosts same-origin public documents. */ }
    } else if (wasPublic.current) {
      wasPublic.current = false;
      firstPath.current = null;
      requestAnimationFrame(() => {
        window.scrollTo(0, scroll.current);
        previousFocus.current?.focus?.({ preventScroll: true });
      });
    }
  }, [page]);

  return <>
    <div hidden={Boolean(page)}>{children}</div>
    {page && <iframe ref={frame} className="public-page-frame" title="Matrik"
      src={firstPath.current || page.path}
      onLoad={() => {
        const win = frame.current?.contentWindow;
        try {
          if (win && win.location.pathname !== page.path) win.location.replace(page.path);
          else win?.focus();
        } catch {}
      }} />}
  </>;
}
