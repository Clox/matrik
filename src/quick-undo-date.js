export function quickUndoReturnDate(registration, currentDate, navigationVersion) {
  if (
    registration?.autoAdvancedTo === currentDate &&
    registration.navigationVersion === navigationVersion
  ) return registration.date;
  return null;
}
