// The manifest contains only the cards approved for public display.
(async () => {
  const stack = document.querySelector("[data-card-stack]");
  if (!stack) return;
  try {
    const response = await fetch("/card-previews/manifest.json", { cache: "no-store" });
    if (!response.ok) return;
    const manifest = await response.json();
    if (!Array.isArray(manifest.cards)) return;
    const preferred = ["M001", "M013"];
    const seen = new Set();
    const cards = manifest.cards.filter(card => {
      if (!card || typeof card.id !== "string" || seen.has(card.id) ||
          !/^[a-f0-9]{64}\.webp$/.test(card.front)) return false;
      seen.add(card.id);
      return true;
    }).sort((a, b) => (preferred.includes(a.id) ? preferred.indexOf(a.id) : 2) -
      (preferred.includes(b.id) ? preferred.indexOf(b.id) : 2) || a.id.localeCompare(b.id));
    if (!cards.length) return;
    // The last element is painted in front.
    const selected = cards.slice(0, 2).reverse();
    const cardsToShow = selected.map(card => {
      const image = document.createElement("img");
      image.src = "/card-previews/" + card.front;
      image.alt = "";
      image.width = manifest.width;
      image.height = manifest.height;
      const cardElement = document.createElement("span");
      cardElement.className = "physical-card";
      cardElement.append(image);
      return { image, cardElement };
    });
    await Promise.all(cardsToShow.map(({ image }) => image.decode()));
    stack.append(...cardsToShow.map(({ cardElement }) => cardElement));
    stack.closest(".card-story")?.classList.add("has-cards");
  } catch { /* No approved card manifest has been installed yet. */ }
})();
