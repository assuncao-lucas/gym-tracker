/**
 * CSV text from rows of cells. Cells holding the separator, a quote or a line break are quoted.
 * Starts with a byte-order mark so Excel reads the accents (UTF-8) correctly.
 */
export function toCsv(rows: readonly (readonly (string | number)[])[], separator: ',' | ';'): string {
  const cell = (value: string | number) => {
    const s = String(value)
    return s.includes(separator) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '﻿' + rows.map((row) => row.map(cell).join(separator)).join('\r\n') + '\r\n'
}
