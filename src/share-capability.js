export function supportsTextShare(platform, text) {
  if (typeof platform?.share !== "function") return false;
  if (typeof platform.canShare !== "function") return true;
  try {
    return platform.canShare({ text });
  } catch {
    return false;
  }
}
