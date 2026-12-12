/** The mascot can wear the coat of any of these cats (see ui/Cat.tsx). */
export const CATS = ['orange', 'tortie', 'whiteTabby', 'dilute'] as const
export type CatId = (typeof CATS)[number]

export const CAT_KEY = 'gym-tracker.cat'

export function loadCat(): CatId {
  const saved = localStorage.getItem(CAT_KEY)
  return (CATS as readonly string[]).includes(saved ?? '') ? (saved as CatId) : 'orange'
}

/**
 * Where the cat shows during a workout: a panel always on the workout screen (lifting, asleep while
 * resting), only while resting (the default), or not at all.
 */
export const CAT_STAGES = ['always', 'rest', 'off'] as const
export type CatStage = (typeof CAT_STAGES)[number]

export const CAT_STAGE_KEY = 'gym-tracker.catStage'

export function loadCatStage(): CatStage {
  const saved = localStorage.getItem(CAT_STAGE_KEY)
  return (CAT_STAGES as readonly string[]).includes(saved ?? '') ? (saved as CatStage) : 'rest'
}
