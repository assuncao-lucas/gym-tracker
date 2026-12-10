import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { repo } from '../data/instance'
import { BackupError, makeBackup, parseBackup, type BackupData } from '../domain/backup'
import { estimatedOneRepMax, toDisplayWeight } from '../domain/calc'
import { toCsv } from '../domain/csv'
import type { MessageKey } from '../i18n/en'
import type { Prefs } from '../prefsContext'
import { usePrefs } from '../prefsContext'
import { fileDate, saveFile } from './files'

/** One row per completed set of every finished workout, in the current language and unit. */
function csvRows(prefs: Prefs, data: BackupData): (string | number)[][] {
  const { t, unit } = prefs
  const decimal = (v: number) => {
    const s = String(Math.round(v * 100) / 100)
    return prefs.lang === 'pt-BR' ? s.replace('.', ',') : s
  }
  const alive = <T extends { deletedAt?: number }>(r: T) => !r.deletedAt
  const exercises = new Map(data.exercises.map((e) => [e.id, e]))
  const workouts = new Map(data.workouts.filter((w) => alive(w) && w.finishedAt !== undefined).map((w) => [w.id, w]))
  const workoutExercises = new Map(data.workoutExercises.filter(alive).map((we) => [we.id, we]))
  const sets = data.sets
    .filter((s) => alive(s) && s.reps > 0 && workouts.has(s.workoutId) && workoutExercises.has(s.workoutExerciseId))
    .sort(
      (a, b) =>
        workouts.get(a.workoutId)!.startedAt - workouts.get(b.workoutId)!.startedAt ||
        workoutExercises.get(a.workoutExerciseId)!.order - workoutExercises.get(b.workoutExerciseId)!.order ||
        a.order - b.order,
    )
  const setNumber = new Map<string, number>()
  const rows: (string | number)[][] = [
    [
      t('csv.date'),
      t('csv.time'),
      t('csv.exercise'),
      t('csv.muscle'),
      t('csv.set'),
      t('csv.weight', { unit }),
      t('csv.reps'),
      t('csv.e1rm', { unit }),
    ],
  ]
  for (const s of sets) {
    const w = workouts.get(s.workoutId)!
    const exercise = exercises.get(s.exerciseId)
    const n = (setNumber.get(s.workoutExerciseId) ?? 0) + 1
    setNumber.set(s.workoutExerciseId, n)
    const time = new Date(w.startedAt)
    rows.push([
      fileDate(w.startedAt),
      `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`,
      exercise ? prefs.exName(exercise) : '?',
      exercise ? t(`muscle.${exercise.muscleGroup}`) : '',
      n,
      decimal(toDisplayWeight(s.weightKg, unit)),
      s.reps,
      decimal(toDisplayWeight(estimatedOneRepMax(s.weightKg, s.reps), unit)),
    ])
  }
  return rows
}

const ERROR_KEYS: Record<BackupError['code'], MessageKey> = {
  notJson: 'backup.error.notBackup',
  notBackup: 'backup.error.notBackup',
  newerFormat: 'backup.error.newerFormat',
  invalid: 'backup.error.invalid',
}

export function BackupSection() {
  const prefs = usePrefs()
  const { t, lastBackupAt } = prefs
  // Loaded ahead of the tap: iOS only opens the share sheet straight from a user gesture.
  const data = useLiveQuery(() => repo.exportData(), [])
  const fileInput = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<{ text: string; error?: boolean }>()

  const save = async (kind: 'json' | 'csv') => {
    if (!data) return
    setMessage(undefined)
    const now = Date.now()
    try {
      if (kind === 'json') {
        const json = JSON.stringify(makeBackup(data, now, __APP_VERSION__))
        if (await saveFile(`gym-tracker-backup-${fileDate(now)}.json`, 'application/json', json)) {
          prefs.markBackedUp(now)
          setMessage({ text: t('backup.saved') })
        }
      } else {
        const csv = toCsv(csvRows(prefs, data), prefs.lang === 'pt-BR' ? ';' : ',')
        await saveFile(`gym-tracker-${fileDate(now)}.csv`, 'text/csv', csv)
      }
    } catch (e) {
      setMessage({ text: t('backup.error.save', { message: (e as Error).message }), error: true })
    }
  }

  const restore = async (file: File) => {
    setMessage(undefined)
    try {
      const backup = parseBackup(await file.text())
      const workouts = backup.workouts.filter((w) => !w.deletedAt && w.finishedAt !== undefined).length
      const date = backup.exportedAt ? prefs.date(backup.exportedAt) : file.name
      if (!confirm(t('backup.confirmImport', { date, workouts }))) return
      const counts = await repo.importData(backup)
      const changed = Object.values(counts).some((c) => c.added + c.updated > 0)
      setMessage({
        text: changed
          ? t('backup.imported', { added: counts.workouts.added, updated: counts.workouts.updated })
          : t('backup.nothingNew'),
      })
    } catch (e) {
      const key = e instanceof BackupError ? ERROR_KEYS[e.code] : undefined
      setMessage({ text: key ? t(key) : t('backup.error.save', { message: (e as Error).message }), error: true })
    }
  }

  return (
    <section className="backup">
      <h3>{t('backup.title')}</h3>
      <p className="muted">{lastBackupAt ? t('backup.last', { date: prefs.date(lastBackupAt) }) : t('backup.never')}</p>
      <div className="button-column">
        <button className="button primary" disabled={!data} onClick={() => void save('json')}>
          {t('backup.export')}
        </button>
        <button className="button" onClick={() => fileInput.current?.click()}>
          {t('backup.import')}
        </button>
        <button className="button" disabled={!data} onClick={() => void save('csv')}>
          {t('backup.exportCsv')}
        </button>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = '' // so choosing the same file again still triggers a change
          if (file) void restore(file)
        }}
      />
      {message && (
        <p className={message.error ? 'error' : 'success'} role="status">
          {message.text}
        </p>
      )}
      <p className="muted small">{t('backup.help')}</p>
    </section>
  )
}
