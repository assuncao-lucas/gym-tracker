/** The most characters of an exercise's name written on a sheet. */
export const NAME_MAX = 24

/**
 * An exercise's name as written on a sheet: up to NAME_MAX characters, cut after a whole word when
 * one ends far enough in, then "…".
 */
export function shortName(name: string, max = NAME_MAX): string {
  const clean = name.trim().replace(/\s+/g, ' ')
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return (space >= max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.\-–(]+$/, '') + '…'
}
