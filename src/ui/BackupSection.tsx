import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { useAccount } from '../accountContext'
import { repo } from '../data/instance'
import { BackupError, makeBackup, parseBackup, type BackupData } from '../domain/backup'
import { estimatedOneRepMax, tenRepMax, toDisplayWeight } from '../domain/calc'
import { toCsv } from '../domain/csv'
import { writeXlsx } from '../domain/xlsx'
import type { MessageKey } from '../i18n/en'
import type { Prefs } from '../prefsContext'
import { usePrefs } from '../prefsContext'
import { fileDate, saveFile } from './files'
import { askConfirm } from '../dialog'
import { useRidesEnabled } from './rides'

const round = (v: number) => Math.round(v * 100) / 100

/**
 * One row per completed set of every finished workout, in the current language and unit: date,
 * time, exercise, muscle group, set, weight, reps and estimated 1RM (numbers as numbers).
 */
function historyRows(prefs: Prefs, data: BackupData): (string | number)[][] {
  const { t, unit } = prefs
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
      round(toDisplayWeight(s.weightKg, unit)),
      s.reps,
      round(toDisplayWeight(tenRepMax(estimatedOneRepMax(s.weightKg, s.reps)), unit)),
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

/** Exports a backup of this phone's data (as Settings → Backup does), e.g. before it is removed. */
export function ExportBackupButton({ className = 'button' }: { className?: string }) {
  const prefs = usePrefs()
  const { t } = prefs
  // Loaded ahead of the tap: iOS only opens the share sheet straight from a user gesture.
  const data = useLiveQuery(() => repo.exportData(), [])
  const [message, setMessage] = useState<{ text: string; error?: boolean }>()
  const save = async () => {
    if (!data) return
    const now = Date.now()
    try {
      if (await saveFile(`pump-backup-${fileDate(now)}.json`, 'application/json', JSON.stringify(makeBackup(data, now, __APP_VERSION__)))) {
        prefs.markBackedUp(now)
        setMessage({ text: t('backup.saved') })
      }
    } catch (e) {
      setMessage({ text: t('backup.error.save', { message: (e as Error).message }), error: true })
    }
  }
  return (
    <>
      <button className={className} disabled={!data} onClick={() => void save()}>
        {t('backup.export')}
      </button>
      {message && (
        <p className={message.error ? 'error small' : 'success small'} role="status">
          {message.text}
        </p>
      )}
    </>
  )
}

export function BackupSection() {
  const prefs = usePrefs()
  const { t, lastBackupAt } = prefs
  // signed in: the workouts are in the account, so the backup is only an extra copy
  const signedIn = !!useAccount().user
  const ridesEnabled = useRidesEnabled()
  // Loaded ahead of the tap: iOS only opens the share sheet straight from a user gesture.
  const data = useLiveQuery(() => repo.exportData(), [])
  const fileInput = useRef<HTMLInputElement>(null)
  // shown in the section whose button was used
  const [message, setMessage] = useState<{ text: string; error?: boolean; history?: boolean }>()

  const save = async (kind: 'json' | 'csv' | 'xlsx') => {
    if (!data) return
    setMessage(undefined)
    const now = Date.now()
    try {
      if (kind === 'json') {
        const json = JSON.stringify(makeBackup(data, now, __APP_VERSION__))
        if (await saveFile(`pump-backup-${fileDate(now)}.json`, 'application/json', json)) {
          prefs.markBackedUp(now)
          setMessage({ text: t('backup.saved') })
        }
      } else if (kind === 'csv') {
        // the separator and decimal mark follow the app's language (Excel uses the computer's region)
        const comma = prefs.lang !== 'en'
        const rows = historyRows(prefs, data).map((row) => row.map((v) => (typeof v === 'number' && comma ? String(v).replace('.', ',') : v)))
        await saveFile(`pump-${fileDate(now)}.csv`, 'text/csv', toCsv(rows, comma ? ';' : ','))
      } else {
        const xlsx = writeXlsx([{ name: t('backup.historySheet'), rows: historyRows(prefs, data), widths: [12, 8, 32, 14, 6, 12, 8, 12], boldHeader: true }])
        await saveFile(`pump-${fileDate(now)}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xlsx)
      }
    } catch (e) {
      setMessage({ text: t('backup.error.save', { message: (e as Error).message }), error: true, history: kind !== 'json' })
    }
  }

  const status = (history: boolean) =>
    message && !!message.history === history ? (
      <p className={message.error ? 'error' : 'success'} role="status">
        {message.text}
      </p>
    ) : null

  const restore = async (file: File) => {
    setMessage(undefined)
    try {
      const backup = parseBackup(await file.text())
      const workouts = backup.workouts.filter((w) => !w.deletedAt && w.finishedAt !== undefined).length
      const date = backup.exportedAt ? prefs.date(backup.exportedAt) : file.name
      const rides = ridesEnabled ? backup.rides.filter((r) => !r.deletedAt).length : 0
      const question = rides > 0 ? t('backup.confirmImportRides', { date, workouts, rides }) : t('backup.confirmImport', { date, workouts })
      if (!(await askConfirm(question, { confirmLabel: t('common.import') }))) return
      const counts = await repo.importData(backup)
      const changed = Object.values(counts).some((c) => c.added + c.updated > 0)
      const { added, updated } = counts.workouts
      const ridesChanged = ridesEnabled && counts.rides.added + counts.rides.updated > 0
      setMessage({
        text: !changed
          ? t('backup.nothingNew')
          : ridesChanged
            ? t('backup.importedRides', { added, updated, ridesAdded: counts.rides.added, ridesUpdated: counts.rides.updated })
            : t('backup.imported', { added, updated }),
      })
    } catch (e) {
      const key = e instanceof BackupError ? ERROR_KEYS[e.code] : undefined
      setMessage({ text: key ? t(key) : t('backup.error.save', { message: (e as Error).message }), error: true })
    }
  }

  return (
    <>
    <section className="backup">
      <h3>{t('backup.title')}</h3>
      {signedIn && <p className="muted">{t('backup.inAccount')}</p>}
      {(lastBackupAt || !signedIn) && <p className="muted">{lastBackupAt ? t('backup.last', { date: prefs.date(lastBackupAt) }) : t('backup.never')}</p>}
      <div className="button-column">
        <button className="button primary" disabled={!data} onClick={() => void save('json')}>
          {t('backup.export')}
        </button>
        <button className="button" onClick={() => fileInput.current?.click()}>
          {t('backup.import')}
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
      {status(false)}
      <p className="muted small">{t('backup.help')}</p>
      {ridesEnabled && <p className="muted small">{t('backup.helpRides')}</p>}
    </section>

    <section className="backup history-export">
      <h3>{t('history.exportTitle')}</h3>
      <p className="muted">{t('history.exportHint')}</p>
      <div className="button-row">
        <button className="button" disabled={!data} onClick={() => void save('xlsx')}>
          Excel
        </button>
        <button className="button" disabled={!data} onClick={() => void save('csv')}>
          CSV
        </button>
      </div>
      {status(true)}
    </section>
    </>
  )
}
