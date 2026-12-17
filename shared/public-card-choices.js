// The two examples explicitly requested for the public About page.
export const ABOUT_CARD_IDS = ["M001", "M013"];
export const isAboutCard = id => ABOUT_CARD_IDS.includes(id);

export function publicCardEligible(recipe) {
  const status = String(recipe?.status || "").trim().toLowerCase();
  return status === "aktiv" || (status === "utkast" && isAboutCard(recipe?.id));
}
