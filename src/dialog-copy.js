// Dialog text is grouped here so a later language pass can replace the strings in one place.
export const dialogCopy = {
  cancel: "Avbryt",
  meal: {
    removeTitle: "Ta bort från planeringen?",
    removeConfirm: "Ta bort",
    activeShopping: "Rätten ingår i en aktiv inventering eller inköpslista.",
    discardTitle: "Avbryt inköpsplaneringen?",
    discardBody: "Den öppna inköpslistan och dess avbockningar tas bort. Måltidsplaneringen och tidigare bekräftade inköp sparas.",
    discardConfirm: "Avbryt planeringen",
  },
  household: {
    editPerson: "Redigera person",
    name: "Namn",
    save: "Spara",
    removeMemberTitle: "Ta bort medlemskap?",
    removeMemberConfirm: "Ta bort medlemskap",
    removePersonMember: (name) => `Avsluta medlemskapet för ${name}? Personposten och omdömena bevaras.`,
    removeUnlinkedMember: (name) => `Avsluta medlemskapet för ${name}? Personen förlorar åtkomst till planering och historik.`,
    leaveTitle: (name) => `Lämna ${name}?`,
    leaveBody: "Du förlorar åtkomst till planering och historik. Personposter och omdömen finns kvar.",
    leaveConfirm: "Lämna hushållet",
    closeTitle: (name) => `Avsluta ${name}?`,
    closeBody: "Alla medlemmar förlorar åtkomst till planering och historik. Skriv hushållets namn exakt för att bekräfta.",
    closeInput: "Hushållets namn",
    closeConfirm: "Avsluta hushållet",
  },
  price: {
    unsavedTitle: "Stäng redigeringen?",
    unsavedBody: "Du har osparade ändringar.",
    unsavedConfirm: "Stäng utan att spara",
  },
};
