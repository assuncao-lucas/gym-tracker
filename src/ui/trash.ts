/** How long deleted workouts stay in the trash, in days. */
export const TRASH_DAYS = 30

/** The earliest deletion time still in the trash, as of `now`. */
export const trashSince = (now: number) => now - TRASH_DAYS * 86_400_000
