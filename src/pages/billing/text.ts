/** Dates and counts, said the same way in every Billing card. */
export const longDay = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
});

export const plural = (count: number, one: string): string =>
  `${String(count)} ${count === 1 ? one : `${one}s`}`;
