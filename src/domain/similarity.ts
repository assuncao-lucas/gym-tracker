// Whether two exercise names probably mean the same exercise ("Supino reto barra" and "Supino
// reto com barra"), to offer the existing one instead of creating a duplicate. Plain strings only:
// the caller compares the names in every language.

/** Little words that do not tell exercises apart, in the app's languages. */
const FILLER = new Set([
  // pt
  'com', 'de', 'da', 'do', 'das', 'dos', 'no', 'na', 'nos', 'nas', 'em', 'e', 'a', 'o', 'as', 'os', 'para', 'pra', 'ao',
  // en
  'the', 'with', 'on', 'of', 'and', 'in', 'for', 'an',
  // fr
  'au', 'aux', 'avec', 'la', 'le', 'les', 'du', 'des', 'en', 'et', 'pour', 'sur', 'un', 'une',
  // es
  'con', 'el', 'los', 'las', 'y', 'al', 'del', 'por',
])

/** Lower-case, accent-free words of a name, without punctuation and little words. */
export function nameWords(name: string): string[] {
  const words = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
  const meaningful = words.filter((w) => !FILLER.has(w))
  return meaningful.length ? meaningful : words
}

/** Edit distance (insertions, deletions, substitutions). */
export function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = row
  }
  return prev[b.length]
}

/**
 * How far apart two words are, or undefined when they are different words. Plurals match
 * ("halter"/"halteres", "reto"/"retos"), and typos in words of five letters or more; numbers and
 * shorter words must be equal ("45" ≠ "90", "remo" ≠ "reto").
 */
function wordDistance(a: string, b: string): number | undefined {
  if (a === b) return 0
  if (/\d/.test(a) || /\d/.test(b) || Math.min(a.length, b.length) < 4) return undefined
  const [short, long] = a.length <= b.length ? [a, b] : [b, a]
  if (long.startsWith(short)) return 1
  if (short.length < 5) return undefined
  const d = editDistance(a, b)
  return d <= (short.length >= 7 ? 2 : 1) ? d : undefined
}

/**
 * How different two names are (0 = the same words), or undefined when they look like different
 * exercises. Similar means: the same words in any order, with typos or plurals (at least one word
 * spelled the same), or the same letters split differently ("Legpress" / "Leg press"). A word more
 * or less is not similar: it is usually a variation ("Rosca Scott" / "Rosca Scott na máquina").
 */
export function nameDifference(a: string, b: string): number | undefined {
  const wa = nameWords(a)
  const wb = nameWords(b)
  if (!wa.length || !wb.length) return undefined
  // also catches words joined or split differently ("Legpress" / "Leg press")
  if (wa.join('') === wb.join('')) return 0
  if (wa.length === wb.length) {
    const free = [...wb]
    let total = 0
    let exact = 0
    let matched = true
    for (const word of wa) {
      let best = -1
      let bestDistance = Infinity
      free.forEach((other, i) => {
        const d = wordDistance(word, other)
        if (d !== undefined && d < bestDistance) [best, bestDistance] = [i, d]
      })
      if (best < 0) {
        matched = false
        break
      }
      free.splice(best, 1)
      total += bestDistance
      if (bestDistance === 0) exact++
    }
    // a one-word name has no other word to anchor it: its typo is enough
    if (matched && (exact > 0 || wa.length === 1)) return total
  }
  return undefined
}
