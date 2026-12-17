// Standalone information pages also work without the application or its API.
// When hosted by the app, delegate navigation so its current view stays mounted.
(() => {
  for (const link of document.querySelectorAll("[data-desktop-image][data-mobile-image]")) {
    const mobile = window.matchMedia("(max-width: 700px)");
    const update = () => { link.href = mobile.matches ? link.dataset.mobileImage : link.dataset.desktopImage; };
    update();
    mobile.addEventListener("change", update);
  }
  if (window.parent === window || !window.frameElement?.classList.contains("public-page-frame")) return;
  const pages = new Set(["/om/", "/integritet/", "/es/om/", "/es/integritet/", "/"]);
  const send = (path, language) => window.parent.postMessage({ type: "matrik:public-navigation", path, language }, location.origin);
  document.addEventListener("click", event => {
    const link = event.target.closest?.("a[href]");
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target) return;
    const url = new URL(link.href, location.href);
    if (url.origin === location.origin && pages.has(url.pathname) && !url.search && !url.hash) {
      event.preventDefault(); send(url.pathname);
    } else if (url.origin !== location.origin || /\/demo\//.test(url.pathname)) {
      link.target = "_blank"; link.rel = "noopener";
    }
  });
  document.addEventListener("languagechange", event => {
    const picker = event.target;
    if (!picker.matches?.("matrik-language-picker[data-page]")) return;
    const language = event.detail;
    const entry = window.MatrikLanguages?.find(item => item.code === language);
    if (!entry || !["om", "integritet"].includes(picker.dataset.page)) return;
    event.stopImmediatePropagation();
    try {
      localStorage.setItem("matrik.language.prelogin", language);
      localStorage.setItem("matrik.language.prelogin.explicit", "1");
      localStorage.setItem("matrik.language.public.pending", language);
    } catch {}
    send(entry.prefix + "/" + picker.dataset.page + "/", language);
  }, true);
})();
