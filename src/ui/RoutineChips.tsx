import type { MuscleGroup } from '../domain/types'
import { usePrefs } from '../prefsContext'

/** Chips to show the routines of one muscle group, or all; only when there are two groups or more. */
export function RoutineChips({ groups, shown, onChange }: { groups: readonly MuscleGroup[]; shown: MuscleGroup | undefined; onChange(group: MuscleGroup | undefined): void }) {
  const { t } = usePrefs()
  if (groups.length < 2) return null
  return (
    <div className="chips" role="group" aria-label={t('routines.filter')}>
      <button type="button" className={shown ? 'chip' : 'chip selected'} aria-pressed={!shown} onClick={() => onChange(undefined)}>
        {t('routines.all')}
      </button>
      {groups.map((g) => (
        <button key={g} type="button" className={shown === g ? 'chip selected' : 'chip'} aria-pressed={shown === g} onClick={() => onChange(g)}>
          {t(`muscle.${g}`)}
        </button>
      ))}
    </div>
  )
}
