// Shared by the application and the public information pages.
(() => {
  const languages = window.MatrikLanguages;
  if (!Array.isArray(languages) || !languages.length) return;
  const globe = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20"/></svg>';
  const arrow = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  class LanguagePicker extends HTMLElement {
    static observedAttributes = ["language"];
    connectedCallback() {
      if (this.querySelector("select")) return;
      this.innerHTML = globe + '<span aria-hidden="true"></span>' + arrow + '<select></select>';
      const select = this.querySelector("select");
      for (const language of languages) select.add(new Option(language.name, language.code));
      select.addEventListener("change", () => {
        this.setAttribute("language", select.value);
        this.dispatchEvent(new CustomEvent("languagechange", { detail: select.value, bubbles: true }));
      });
      this.update();
    }
    attributeChangedCallback() { this.update(); }
    update() {
      const language = languages.find(item => item.code === this.getAttribute("language")) || languages[0];
      const select = this.querySelector("select");
      if (!select) return;
      select.value = language.code;
      select.setAttribute("aria-label", language.code === "es" ? "Idioma" : "Språk");
      this.querySelector("span").textContent = language.name;
    }
  }
  if (!customElements.get("matrik-language-picker")) customElements.define("matrik-language-picker", LanguagePicker);
  document.addEventListener("languagechange", event => {
    const picker = event.target;
    if (!(picker instanceof LanguagePicker) || !picker.dataset.page) return;
    const language = event.detail;
    if (!languages.some(item => item.code === language)) return;
    try {
      localStorage.setItem("matrik.language.prelogin", language);
      localStorage.setItem("matrik.language.prelogin.explicit", "1");
      localStorage.setItem("matrik.language.public.pending", language);
    } catch { /* Navigation still works when storage is unavailable. */ }
    const page = picker.dataset.page;
    const selected = languages.find(item => item.code === language);
    const destination = ["om", "integritet"].includes(page) && selected
      ? `${selected.prefix}/${page}/` : null;
    if (destination) location.assign(destination);
  });
})();
