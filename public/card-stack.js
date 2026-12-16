// The manifest contains only active, editorially selected cards.
(async () => {
  const stack = document.querySelector("[data-card-stack]");
  if (!stack) return;
  try {
    const response = await fetch("/card-previews/manifest.json", { cache: "no-store" });
    if (!response.ok) return;
    const manifest = await response.json();
    if (!Array.isArray(manifest.cards) || manifest.cards.length < (manifest.minimumCards === 2 ? 2 : 3)) return;
    const cards = [...manifest.cards];
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    const selected = cards.slice(0, 3);
    if (new Set(selected.map(card => card.id)).size !== selected.length ||
        selected.some(card => !/^[a-f0-9]{64}\.webp$/.test(card.front))) return;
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
