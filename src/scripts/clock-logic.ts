/** The calendar's 42 cells (6 weeks, Monday first): day numbers, null for the blanks. Always 6 weeks, the most a
 * month spans, so the popup never changes size. */
export function monthCells(y: number, m: number): (number | null)[] {
  const lead = (new Date(y, m, 1).getDay() + 6) % 7;
  const cells: (number | null)[] = [
    ...Array(lead).fill(null),
    ...Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => i + 1),
  ];
  while (cells.length < 42) cells.push(null);
  return cells;
}
