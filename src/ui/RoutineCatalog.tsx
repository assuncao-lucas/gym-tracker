import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { repo } from '../data/instance'
import type { MuscleGroup } from '../domain/types'
import { filterByGroup, routinesForDay } from '../domain/weekdays'
import { usePrefs } from '../prefsContext'
import { PencilIcon, TrashIcon } from './icons'
import { RoutineChips } from './RoutineChips'
import { RoutinePlan } from './RoutineDetails'
import { useRoutineSheets } from './routineSheets'
import { WeekPlanner } from './WeekPlan'
import { useToday } from './today'
import { takeRoutinesRequest } from './catalogScroll'

/**
 * The routines, in the Workout tab when no workout runs: import or create one, filter by muscle
 * group, start one. Those planned for today are tagged.
 */
export function RoutineCatalog({ onStart, beforeRoutines }: { onStart(routineId: string): void; beforeRoutines?: ReactNode }) {
  const { t } = usePrefs()
  const routines = useLiveQuery(() => repo.listRoutines(), [], [])
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const exerciseById = new Map(exercises.map((e) => [e.id, e]))
  // the muscle group the list shows (a routine is under each group it works)
  const [group, setGroup] = useState<MuscleGroup>()
  const filtered = filterByGroup(routines, exerciseById, group)
  const today = new Set(routinesForDay(routines, useToday()).map((r) => r.id))
  const sheets = useRoutineSheets(routines, exerciseById, onStart)
  const [planning, setPlanning] = useState(false)
  // opened from elsewhere to pick a routine: the screen goes down to them, once they are drawn
  const section = useRef<HTMLElement>(null)
  const [scrollTo, setScrollTo] = useState(takeRoutinesRequest)
  useEffect(() => {
    if (!scrollTo) return
    const frame = requestAnimationFrame(() => {
      section.current?.scrollIntoView({ block: 'start' })
      if (routines.length > 0) setScrollTo(false)
    })
    return () => cancelAnimationFrame(frame)
  }, [scrollTo, routines.length])
  return (
    <>
    {/* the weekly plan, above the routines it is made of */}
    {routines.length > 0 && (
      <button className="button week-plan-button" onClick={() => setPlanning(true)}>
        📅 {t('week.title')}
      </button>
    )}
    {beforeRoutines}
    {planning && <WeekPlanner routines={routines} onOpen={sheets.open} onClose={() => setPlanning(false)} />}
    <section className="routine-catalog" ref={section}>
      <h3 className="group-title">{t('routines.title')}</h3>
      <div className="routine-actions" data-tour="routines">
        <button className="routine-action" onClick={sheets.openImport}>
          <span className="ai-badge">✨ {t('routines.aiBadge')}</span>
          <span className="routine-action-title">📄 {t('routines.import')}</span>
          <span className="routine-action-hint">{t('routines.importHint')}</span>
        </button>
        <button className="routine-action" onClick={sheets.openNew}>
          <span className="routine-action-title">+ {t('routines.new')}</span>
          <span className="routine-action-hint">{t('routines.newHint')}</span>
        </button>
      </div>
      {routines.length === 0 && <p className="muted small">{t('routines.empty')}</p>}
      <RoutineChips groups={filtered.groups} shown={filtered.shown} onChange={setGroup} />
      <ul className="routine-list">
        {filtered.routines.map((r) => (
          <li key={r.id} className="card routine-card">
            <div className="card-header">
              <h2>
                <button className="link-button" onClick={() => sheets.open(r)}>
                  {r.name}
                </button>
                {today.has(r.id) && <span className="tag today-tag">{t('week.todayTitle')}</span>}
              </h2>
              <button className="button primary small" onClick={() => onStart(r.id)}>
                {t('routines.start')}
              </button>
            </div>
            <RoutinePlan routine={r} exerciseById={exerciseById} />
            <div className="routine-card-footer">
              <button className="icon-button" onClick={() => sheets.edit(r)} aria-label={t('routines.edit')}>
                <PencilIcon />
              </button>
              <button className="icon-button danger-text" onClick={() => sheets.remove(r)} aria-label={t('routines.delete')}>
                <TrashIcon />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {sheets.sheets}
    </section>
    </>
  )
}
