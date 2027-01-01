import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { repo } from '../data/instance'
import { dayText, pastStart } from '../domain/pastWorkout'
import { maxWeeksBack, periodBounds, programOf, type Program, type ProgramPeriod } from '../domain/programs'
import type { Routine } from '../domain/types'
import { askConfirm } from '../dialog'
import { useNav } from '../nav'
import { usePrefs } from '../prefsContext'
import { Sheet } from './common'
import { PencilIcon, TrashIcon } from './icons'
import { archiveProgram, deleteProgram, saveProgram } from './programs'
import { SummaryReport } from './SummaryReport'
import { useToday } from './today'
import { useWeekStart } from './weekStart'
import { DateInput } from './DateInput'

/** A plan's start day, short: "5 jan." (with the year when it is not this one). */
function useShortDate(): (ms: number) => string {
  const { lang } = usePrefs()
  const now = useToday()
  return (ms) =>
    new Intl.DateTimeFormat(lang, {
      day: 'numeric',
      month: 'short',
      ...(new Date(ms).getFullYear() !== new Date(now).getFullYear() && { year: 'numeric' }),
    }).format(ms)
}

const letter = (i: number) => String.fromCharCode(65 + (i % 26))

/**
 * Create or edit a plan: its name, the day it started, and its routines in the order they are done
 * (moved with the arrows). A routine in another active plan moves to this one when saved.
 */
export function ProgramEditor({
  program,
  routineIds,
  name: givenName,
  routines,
  programs,
  onClose,
}: {
  program?: Program
  /** A new plan's routines to start with (say, those just imported). */
  routineIds?: string[]
  /** A new plan's name to start with (the one an imported sheet gave). */
  name?: string
  /** Every routine, in the Workout tab's order. */
  routines: readonly Routine[]
  programs: readonly Program[]
  onClose(): void
}) {
  const { t } = usePrefs()
  const today = useToday()
  const shortDate = useShortDate()
  const [name, setName] = useState(program?.name ?? givenName ?? (routineIds ? t('programs.defaultName', { date: shortDate(today) }) : ''))
  const [date, setDate] = useState(dayText(program?.startedAt ?? today))
  const [chosen, setChosen] = useState<string[]>(program?.routineIds ?? routineIds ?? [])
  const [problem, setProblem] = useState<'noName' | 'noRoutines'>()
  const [initial] = useState(() => JSON.stringify([name, date, chosen]))
  const byId = new Map(routines.map((r) => [r.id, r]))
  const listed = chosen.filter((id) => byId.has(id))
  const others = routines.filter((r) => !chosen.includes(r.id))
  const move = (i: number, by: number) => {
    const next = [...listed]
    ;[next[i], next[i + by]] = [next[i + by], next[i]]
    setChosen([...next, ...chosen.filter((id) => !byId.has(id))])
  }
  const close = async () => {
    if (JSON.stringify([name, date, chosen]) === initial || (await askConfirm(t('programs.discardEdits'), { confirmLabel: t('common.discard') }))) onClose()
  }
  const save = () => {
    if (!name.trim()) return setProblem('noName')
    if (listed.length === 0) return setProblem('noRoutines')
    const start = pastStart({ date, time: '00:00' })
    saveProgram({
      ...(program && { id: program.id }),
      name: name.trim(),
      // deleted routines stay, for the summary of the workouts done from them
      routineIds: [...listed, ...chosen.filter((id) => !byId.has(id))],
      startedAt: Number.isNaN(start) ? (program?.startedAt ?? today) : start,
      ...(program?.archivedAt !== undefined && { archivedAt: program.archivedAt }),
    })
    onClose()
  }
  return (
    <Sheet title={program ? t('programs.edit') : t('programs.new')} onClose={() => void close()}>
      <form
        className="form program-editor"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        {!program && <p className="muted small">{t('programs.hint')}</p>}
        <label>
          {t('routines.name')}
          <input type="text" value={name} enterKeyHint="done" onChange={(e) => setName(e.target.value)} />
        </label>
        {problem === 'noName' && !name.trim() && <p className="error small">{t('programs.noName')}</p>}
        <label>
          {t('programs.startedAt')}
          <DateInput label={t('programs.startedAt')} max={dayText(today)} value={date} onChange={setDate} />
        </label>
        <h3 className="group-title">{t('programs.routines')}</h3>
        {problem === 'noRoutines' && listed.length === 0 && <p className="error small">{t('programs.noRoutines')}</p>}
        <ol className="program-routines">
          {listed.map((id, i) => {
            const r = byId.get(id)!
            return (
              <li key={id}>
                <span className="program-letter">{letter(i)}</span>
                <span className="program-routine-name">{r.name}</span>
                <button type="button" className="icon-button" disabled={i === 0} aria-label={t('programs.moveUp', { name: r.name })} onClick={() => move(i, -1)}>
                  ↑
                </button>
                <button
                  type="button"
                  className="icon-button"
                  disabled={i === listed.length - 1}
                  aria-label={t('programs.moveDown', { name: r.name })}
                  onClick={() => move(i, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="icon-button small-icon"
                  aria-label={t('programs.remove', { name: r.name })}
                  onClick={() => setChosen(chosen.filter((x) => x !== id))}
                >
                  ✕
                </button>
              </li>
            )
          })}
        </ol>
        {others.length > 0 && (
          <>
            <h3 className="group-title">{t('programs.others')}</h3>
            <ul className="program-others">
              {others.map((r) => {
                const other = programOf(programs, r.id)
                return (
                  <li key={r.id}>
                    <button type="button" className="button" aria-label={t('programs.add', { name: r.name })} onClick={() => setChosen([...chosen, r.id])}>
                      <span>+ {r.name}</span>
                      {other && other.id !== program?.id && <span className="muted small">{t('programs.inOther', { name: other.name })}</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
          </>
        )}
        <div className="sticky-actions">
          <button type="submit" className="button primary">
            {t('common.save')}
          </button>
        </div>
      </form>
    </Sheet>
  )
}

/** A plan: its routines in order, its summary, Edit, Archive (or Reactivate) and Delete. */
export function ProgramDetails({
  program,
  routines,
  onSummary,
  onEdit,
  onClose,
}: {
  program: Program
  routines: readonly Routine[]
  onSummary(): void
  onEdit(): void
  onClose(): void
}) {
  const { t } = usePrefs()
  const shortDate = useShortDate()
  const byId = new Map(routines.map((r) => [r.id, r]))
  const names = program.routineIds.flatMap((id) => byId.get(id)?.name ?? [])
  const archived = program.archivedAt !== undefined
  return (
    <Sheet title={program.name} onClose={onClose}>
      <div className="routine-details">
        <p className="muted small">{t('programs.since', { date: shortDate(program.startedAt) })}</p>
        <ol className="program-order">
          {names.map((name, i) => (
            <li key={i}>
              <span className="program-letter">{letter(i)}</span> {name}
            </li>
          ))}
        </ol>
        <button className="button primary large" onClick={onSummary}>
          📊 {t('programs.summary')}
        </button>
        <div className="button-row">
          <button className="button" onClick={onEdit}>
            <PencilIcon /> {t('programs.edit')}
          </button>
          <button
            className="button"
            onClick={async () => {
              if (!archived && !(await askConfirm(t('programs.confirmArchive', { name: program.name }), { confirmLabel: t('programs.archive') }))) return
              archiveProgram(program.id, !archived)
              onClose()
            }}
          >
            {t(archived ? 'programs.unarchive' : 'programs.archive')}
          </button>
        </div>
        <button
          className="button danger-text routine-delete"
          onClick={async () => {
            if (!(await askConfirm(t('programs.confirmDelete', { name: program.name }), { confirmLabel: t('common.delete') }))) return
            deleteProgram(program.id)
            onClose()
          }}
        >
          <TrashIcon /> {t('programs.delete')}
        </button>
      </div>
    </Sheet>
  )
}

/** The archived plans, each opening its details (and from there its summary). */
export function ArchivedPrograms({ programs, onOpen, onClose }: { programs: readonly Program[]; onOpen(p: Program): void; onClose(): void }) {
  const { t } = usePrefs()
  const shortDate = useShortDate()
  const archived = programs.filter((p) => p.archivedAt !== undefined)
  return (
    <Sheet title={t('programs.archived', { count: archived.length })} onClose={onClose}>
      {archived.length === 0 && <p className="muted">{t('programs.empty')}</p>}
      <ul className="week-workouts">
        {archived.map((p) => (
          <li key={p.id}>
            <button onClick={() => onOpen(p)}>
              <span>
                📑 {p.name}
                <span className="summary-sets">
                  {shortDate(p.startedAt)} – {shortDate(p.archivedAt!)}
                </span>
              </span>
              <span className="muted" aria-hidden="true">
                ›
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}

/**
 * A plan's summary over a period (since it started, or the last weeks): its workouts, how regular
 * they were, and each exercise from its first workout in the period to
 * its last, routine by routine, the largest rise first.
 */
export function ProgramSummarySheet({ program, onClose }: { program: Program; onClose(): void }) {
  const prefs = usePrefs()
  const { t, lang } = prefs
  const { openExercise } = useNav()
  const now = useToday()
  const [chosen, setPeriod] = useState<ProgramPeriod>('start')
  // to the end of today, so today's workouts count
  const end = now + 86_400_000
  // the weeks back go as far as the plan's start: never more weeks than it has run
  const weekStart = useWeekStart()
  const maxWeeks = maxWeeksBack(program, end, weekStart)
  const period = typeof chosen === 'number' ? Math.min(chosen, maxWeeks) : chosen
  const { from, to } = periodBounds(program, period || 'start', end, weekStart)
  const data = useLiveQuery(async () => {
    const [summary, exercises, routineNames] = await Promise.all([repo.programSummary(program.routineIds, from, to, weekStart), repo.listExercises(), repo.routineNames()])
    return { summary, names: new Map(exercises.map((e) => [e.id, prefs.exName(e)])), routineNames }
  }, [program, from, to, lang, weekStart])
  const range = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric' }).formatRange(from, Math.max(from, Math.min(to, now)))
  return (
    <Sheet title={t('programs.summary')} onClose={onClose}>
      <div className="program-summary">
        <h2 className="program-summary-name">{program.name}</h2>
        {/* the current week alone is the same as since the start: from two weeks on */}
        {maxWeeks > 1 && (
          <div className="segmented" role="group" aria-label={t('programs.periodLabel')}>
            <button className={period === 'start' ? 'selected' : undefined} aria-pressed={period === 'start'} onClick={() => setPeriod('start')}>
              {t('programs.period.start')}
            </button>
            <button
              className={period !== 'start' ? 'selected' : undefined}
              aria-pressed={period !== 'start'}
              onClick={() => setPeriod(typeof chosen === 'number' ? chosen : Math.min(4, maxWeeks))}
            >
              {t('programs.period.last')}
            </button>
          </div>
        )}
        {typeof period === 'number' && period > 0 && (
          <div className="stepper program-weeks">
            <button type="button" className="button small" disabled={period <= 1} aria-label={t('programs.fewerWeeks')} onClick={() => setPeriod(period - 1)}>
              −
            </button>
            <output>{t(period === 1 ? 'programs.weeks.one' : 'programs.weeks', { count: period })}</output>
            <button type="button" className="button small" disabled={period >= maxWeeks} aria-label={t('programs.moreWeeks')} onClick={() => setPeriod(period + 1)}>
              +
            </button>
          </div>
        )}
        <p className="muted small center">{range}</p>
        {data && (
          <SummaryReport
            summary={data.summary}
            names={data.names}
            routineNames={data.routineNames}
            extra={t(program.routineIds.length === 1 ? 'programs.routineCount.one' : 'programs.routineCount', { count: program.routineIds.length })}
            onOpenExercise={(id) => {
              onClose()
              openExercise(id)
            }}
          />
        )}
      </div>
    </Sheet>
  )
}
