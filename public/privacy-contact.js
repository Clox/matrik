/*
 * Single source of truth for the privacy notice's controller and contact details.
 * Do not add a residential address or personal identity number here.
 * Set a privacy-specific email only after it has actually been established.
 */
window.MATRIK_PRIVACY_CONTACT = Object.freeze({
  controller: Object.freeze({
    kind: "individual",
    fullName: "Oscar Jonsson",
    organizationName: "",
    organizationNumber: "",
  }),
  contact: Object.freeze({
    privacyEmail: "",
    privacyEmailVerified: false,
    generalEmail: "kontakt@matrik.se",
    generalEmailVerified: true,
  }),
});

(() => {
  const settings = window.MATRIK_PRIVACY_CONTACT;
  const controller = settings.controller.kind === "organization"
    ? [settings.controller.organizationName, settings.controller.organizationNumber
        ? "organisationsnummer " + settings.controller.organizationNumber : ""]
        .filter(Boolean).join(" · ")
    : settings.controller.fullName;
  for (const element of document.querySelectorAll("[data-privacy-controller]"))
    element.textContent = controller || element.dataset.pendingText || "";

  const contact = settings.contact;
  const address = contact.privacyEmailVerified && contact.privacyEmail
    ? contact.privacyEmail
    : contact.generalEmailVerified && contact.generalEmail
      ? contact.generalEmail : "";
  for (const element of document.querySelectorAll("[data-privacy-contact]")) {
    if (address) {
      const link = document.createElement("a");
      link.href = "mailto:" + address;
      link.textContent = address;
      element.replaceChildren(link);
    } else {
      element.textContent = element.dataset.pendingText || "";
    }
  }
})();
