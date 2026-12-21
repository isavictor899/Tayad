export const formatDate = (d: Date | string) =>
  new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export const formatShort = (d: Date) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export const pages = (from: number | null, to: number | null) =>
  from == null ? '' : to && to !== from ? `pp. ${from}–${to}` : `p. ${from}`;

/** "1 note", "3 notes". */
export const plural = (n: number, word: string, many = word + 's') => `${n} ${n === 1 ? word : many}`;
