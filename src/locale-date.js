export function localeDate(options) {
  const formatter = () => new Intl.DateTimeFormat(
    typeof document !== "undefined" && document.documentElement.lang === "es" ? "es-CO" : "sv-SE",
    options,
  );
  return {
    format: (date) => formatter().format(date),
    formatRange: (from, to) => formatter().formatRange(from, to),
  };
}
