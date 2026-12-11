/**
 * A message may contain one handwritten correction, written `[old|new]`: "Bora [treinar|malhar] hoje?"
 * shows "treinar" struck through with "malhar" written over it. Messages without one are plain.
 */
export interface Correction {
  before: string
  old: string
  fix: string
  after: string
}

export function parseCorrection(text: string): Correction | null {
  const m = /^(.*?)\[([^|\]]+)\|([^\]]+)\](.*)$/s.exec(text)
  return m ? { before: m[1], old: m[2], fix: m[3], after: m[4] } : null
}

/** The message as it reads once corrected, for screen readers: "Bora malhar hoje?". */
export function correctedText(text: string): string {
  const c = parseCorrection(text)
  return c ? c.before + c.fix + c.after : text
}
