/** The mascot can wear the coat of any of these cats (see ui/Cat.tsx). */
export const CATS = ['orange', 'tortie', 'whiteTabby', 'dilute'] as const
export type CatId = (typeof CATS)[number]

export const CAT_KEY = 'gym-tracker.cat'

export function loadCat(): CatId {
  const saved = localStorage.getItem(CAT_KEY)
  return (CATS as readonly string[]).includes(saved ?? '') ? (saved as CatId) : 'orange'
}

/**
 * Whether the cat shows during a workout: on (a panel on the workout screen, lifting, asleep while
 * resting; it can be minimized for the rest of the workout) or off.
 */
export const CAT_STAGES = ['on', 'off'] as const
export type CatStage = (typeof CAT_STAGES)[number]

export const CAT_STAGE_KEY = 'gym-tracker.catStage'

/** On unless turned off (always and rest of v0.27 and before are now on). */
export function loadCatStage(): CatStage {
  return localStorage.getItem(CAT_STAGE_KEY) === 'off' ? 'off' : 'on'
}
