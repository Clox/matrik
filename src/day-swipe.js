export function swipeDayOffset(start, end, elapsed, selectedText = false) {
  if (!start || !end || selectedText || elapsed > 800) return 0;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (Math.abs(dx) < 80 || Math.abs(dx) < Math.abs(dy) * 1.6) return 0;
  return dx < 0 ? 1 : -1;
}
