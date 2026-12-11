/** The mascot can wear the coat of any of these cats (see ui/Cat.tsx). */
export const CATS = ['orange', 'tortie', 'whiteTabby', 'dilute'] as const
export type CatId = (typeof CATS)[number]

export const CAT_KEY = 'gym-tracker.cat'

export function loadCat(): CatId {
  const saved = localStorage.getItem(CAT_KEY)
  return (CATS as readonly string[]).includes(saved ?? '') ? (saved as CatId) : 'orange'
}
