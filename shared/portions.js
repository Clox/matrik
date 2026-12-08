export const validServings = (value) =>
  /^[1-9]\d{0,2}$/.test(String(value)) && Number(value) <= 100;
