// The manifest contains only the currently selected, active published cards.
// Requested positions take effect when those cards are eligible and selected.
(async () => {
  const stack = document.querySelector("[data-card-stack]");
  if (!stack) return;
  try {
    const response = await fetch("/card-previews/manifest.json", { cache: "no-store" });
    if (!response.ok) return;
    const manifest = await response.json();
    if (!Array.isArray(manifest.cards)) return;
    const preferred = ["M001", "M013", "M039"];
    const priority = id => preferred.includes(id) ? preferred.indexOf(id) : preferred.length;
    const seen = new Set();
    const cards = manifest.cards.filter(card => {
      if (!card || typeof card.id !== "string" || seen.has(card.id) ||
          !/^[a-f0-9]{64}\.webp$/.test(card.front)) return false;
      seen.add(card.id);
      return true;
    }).sort((a, b) => priority(a.id) - priority(b.id) || a.id.localeCompare(b.id));
    if (cards.length < (manifest.minimumCards === 2 ? 2 : 3)) return;
    // The last element is painted in front.
    const selected = cards.slice(0, 3).reverse();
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
