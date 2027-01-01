import { normalizeForSearch, type Language } from '../i18n/translate'
import type { ImportedItem, ImportedRoutine } from './routineImport'
import type { ExerciseTarget } from './types'

/** The template's columns, in order. */
export const SHEET_COLUMNS = ['plan', 'routine', 'exercise', 'sets', 'reps', 'weight', 'rest', 'drop', 'superset', 'notes'] as const
export type SheetColumn = (typeof SHEET_COLUMNS)[number]

/** The template's header in each language (what the app hands out). */
export const SHEET_HEADERS: Record<Language, Record<SheetColumn, string>> = {
  'pt-BR': { plan: 'ficha', routine: 'rotina', exercise: 'exercicio', sets: 'series', reps: 'repeticoes', weight: 'carga_kg', rest: 'descanso', drop: 'drop', superset: 'superset', notes: 'observacoes' },
  en: { plan: 'plan', routine: 'routine', exercise: 'exercise', sets: 'sets', reps: 'reps', weight: 'weight_kg', rest: 'rest', drop: 'drop', superset: 'superset', notes: 'notes' },
  fr: { plan: 'cycle', routine: 'programme', exercise: 'exercice', sets: 'series', reps: 'repetitions', weight: 'charge_kg', rest: 'repos', drop: 'drop', superset: 'superset', notes: 'remarques' },
  es: { plan: 'plan', routine: 'rutina', exercise: 'ejercicio', sets: 'series', reps: 'repeticiones', weight: 'carga_kg', rest: 'descanso', drop: 'drop', superset: 'superserie', notes: 'notas' },
}

/** Header words accepted for each column, normalized (no accents, units or punctuation). */
const HEADER_WORDS: Record<SheetColumn, string[]> = {
  plan: ['ficha', 'plan', 'plano', 'cycle', 'ciclo', 'mesociclo', 'mesocycle'],
  routine: ['rotina', 'routine', 'programme', 'programa', 'rutina', 'treino', 'workout', 'seance', 'entrenamiento', 'divisao', 'split'],
  exercise: ['exercicio', 'exercise', 'exercice', 'ejercicio', 'nome', 'name', 'nom', 'nombre'],
  sets: ['series', 'serie', 'sets', 'set'],
  reps: ['repeticoes', 'repeticao', 'reps', 'rep', 'repetitions', 'repetition', 'repeticiones', 'repeticion'],
  weight: ['carga', 'peso', 'weight', 'load', 'charge', 'poids', 'kg'],
  rest: ['descanso', 'rest', 'repos', 'intervalo', 'pausa', 'recuperation'],
  drop: ['drop', 'drops', 'dropset', 'dropsets'],
  superset: ['superset', 'supersets', 'superserie', 'biset', 'triset', 'conjugado', 'combinado'],
  notes: ['observacoes', 'observacao', 'obs', 'notes', 'note', 'notas', 'nota', 'remarques', 'remarque', 'observaciones', 'comentarios', 'comments'],
}

const headerKey = (cell: string) =>
  normalizeForSearch(cell)
    .replace(/\((kg|lbs?|s|seg|sec|segundos|seconds|secondes|min)\)/g, '')
    .replace(/[_\s-]+(kg|lbs?|s|seg|sec|segundos|seconds|secondes)$/, '')
    .replace(/[^a-z]/g, '')

function columnOf(cell: string): SheetColumn | undefined {
  const key = headerKey(cell)
  return key ? SHEET_COLUMNS.find((col) => HEADER_WORDS[col].includes(key)) : undefined
}

/**
 * Rows of cells from text: CSV (separated by ";", "," or tabs, as Excel, Google Sheets or an AI
 * write it) or a Markdown table (| a | b |). Code fences and blank lines are skipped; the separator
 * is the one the header line uses most.
 */
export function parseTable(text: string): string[][] {
  const lines = text
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .filter((line) => !/^\s*```/.test(line))
  const first = lines.find((l) => l.trim()) ?? ''
  if (first.trim().startsWith('|')) {
    return lines
      .map((l) => l.trim())
      .filter((l) => l.startsWith('|') && !/^\|[\s:|-]+\|?$/.test(l))
      .map((l) =>
        l
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim()),
      )
  }
  const counts = (['\t', ';', ','] as const).map((sep) => [sep, first.split(sep).length - 1] as const)
  const sep = counts.reduce((a, b) => (b[1] > a[1] ? b : a))[0]
  return splitCsv(lines.join('\n'), sep).filter((row) => row.some((c) => c.trim()))
}

/** RFC 4180 CSV: quoted cells may hold the separator, line breaks and doubled quotes. */
function splitCsv(text: string, sep: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && cell.trim() === '') {
      quoted = true
      cell = ''
    } else if (c === sep) {
      row.push(cell.trim())
      cell = ''
    } else if (c === '\n') {
      row.push(cell.trim())
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  row.push(cell.trim())
  rows.push(row)
  return rows
}

/** "12/10/8" → [12, 10, 8]; "22,5" → [22.5]; null when it is not a list of numbers. */
function numberList(value: string): number[] | null {
  const parts = value.split('/').map((p) => p.trim().replace(',', '.'))
  if (parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null
  return parts.map(Number)
}

/** Rest as seconds: "90", "90s", "1:30", "1min", "1min30", "1 min 30 s", "2'". */
export function parseRest(value: string): number | undefined {
  const v = normalizeForSearch(value).replace(/\s+/g, '')
  if (!v) return undefined
  let m = /^(\d+):(\d{1,2})$/.exec(v)
  if (m) return Number(m[1]) * 60 + Number(m[2])
  m = /^(\d+)(?:s|seg|sec|segundos|seconds|secondes|")?$/.exec(v)
  if (m) return Number(m[1])
  m = /^(\d+)(?:min|minutos?|minutes?|m|')(?:(\d+)(?:s|seg|sec|segundos|seconds|secondes|")?)?$/.exec(v)
  if (m) return Number(m[1]) * 60 + Number(m[2] ?? 0)
  return undefined
}

const LAST = /^(ultima|ultimo|last|derniere|dernier|sim|yes|oui|si|x|1)$/
const EACH = /^(todas|todos|all|each|every|toutes|tous|cada)$/
const NONE = /^(nao|no|non|0|-|nenhum|nenhuma|none|aucun|ninguno)$/

/** The drop column: "", "última", "todas", "2 última", "2". */
function parseDrop(value: string): Pick<ExerciseTarget, 'drops' | 'dropsOn'> | undefined {
  const v = normalizeForSearch(value).replace(/\s+/g, ' ')
  if (!v) return undefined
  if (NONE.test(v)) return { drops: 0 }
  const m = /^(\d+)\s*(?:drops?)?\s*(.*)$/.exec(v)
  const count = m ? Math.min(10, Math.max(1, Number(m[1]))) : 1
  const where = (m ? m[2] : v).replace(/^(na|nas|on|after|apos|depois da|depois das|en|a la|a las|sur)\s+/, '').replace(/\s*(serie|series|set|sets)$/, '').trim()
  if (EACH.test(where)) return { drops: count, dropsOn: 'each' }
  if (!where || LAST.test(where)) return { drops: count }
  return undefined
}

export interface SheetRoutine extends ImportedRoutine {
  /** Runs of consecutive item indices done as supersets. */
  supersets: number[][]
}

/** The routines, and the plan they make up when the sheet names one (a whole plan imported at once). */
export type SheetResult = { ok: true; routines: SheetRoutine[]; planName?: string } | { ok: false; reason: 'noHeader' | 'empty' }

/**
 * Routines from the template's rows: the first row whose cells name an exercise column is the
 * header; every row after it with an exercise is one item of the routine named in its routine
 * column (rows without a routine name join the previous one). The plan column names the plan they
 * make up (its first name counts). Unknown columns are ignored.
 */
export function parseRoutineSheet(rows: readonly (readonly string[])[]): SheetResult {
  const headerIndex = rows.findIndex((row) => row.some((c) => columnOf(c) === 'exercise'))
  if (headerIndex < 0) return { ok: false, reason: 'noHeader' }
  const columns = rows[headerIndex].map(columnOf)
  const get = (row: readonly string[], col: SheetColumn) => {
    const i = columns.indexOf(col)
    return i >= 0 ? String(row[i] ?? '').trim() : ''
  }

  const routines: (SheetRoutine & { labels: string[] })[] = []
  let current: (typeof routines)[number] | undefined
  let planName: string | undefined
  for (const row of rows.slice(headerIndex + 1)) {
    const name = get(row, 'exercise')
    if (!name) continue
    planName ||= get(row, 'plan') || undefined
    const routineName = get(row, 'routine')
    if (!current || (routineName && routineName !== current.name)) {
      current = routines.find((r) => r.name === routineName)
      if (!current) {
        current = { name: routineName, items: [], supersets: [], labels: [] }
        routines.push(current)
      }
    }

    const target: ExerciseTarget = {}
    const sets = /^\d+/.exec(get(row, 'sets'))
    if (sets && Number(sets[0]) > 0) target.sets = Math.min(Number(sets[0]), 50)
    const reps = get(row, 'reps')
    const repsList = numberList(reps)
    if (repsList && repsList.length > 1) target.repsPlan = repsList.map(Math.round)
    else if (reps) target.reps = reps
    const weights = numberList(get(row, 'weight'))
    if (weights?.some((n) => n > 0)) target.weightsPlan = weights
    // a per-set list longer than the sets says how many sets there are
    const longest = Math.max(target.repsPlan?.length ?? 0, weights?.length ?? 0)
    if (!target.sets && longest > 1) target.sets = longest
    // "1:30" typed in a cell Excel formats as a time arrives as a fraction of a day (1 h 30)
    const restCell = get(row, 'rest')
    const rest = /^0\.\d+$/.test(restCell) ? Math.round(Number(restCell) * 1440) : parseRest(restCell)
    if (rest !== undefined) target.restSeconds = rest
    Object.assign(target, parseDrop(get(row, 'drop')))
    const notes = get(row, 'notes')
    if (notes) target.notes = notes

    current.items.push({ name, target } satisfies ImportedItem)
    current.labels.push(normalizeForSearch(get(row, 'superset')))
  }

  const result = routines.map(({ labels, ...routine }) => {
    // consecutive items with the same superset label form one superset
    for (let i = 0; i < labels.length; ) {
      let j = i + 1
      while (labels[i] && j < labels.length && labels[j] === labels[i]) j++
      if (j - i > 1) {
        routine.supersets.push(Array.from({ length: j - i }, (_, k) => i + k))
        // a near-zero rest before the next exercise of the superset is not a rest (it comes after the round)
        for (let k = i; k < j - 1; k++) {
          const { restSeconds, ...target } = routine.items[k].target
          if (restSeconds !== undefined && restSeconds <= 5) routine.items[k] = { ...routine.items[k], target }
        }
      }
      i = j
    }
    return routine
  })
  if (result.length === 0) return { ok: false, reason: 'empty' }
  return { ok: true, routines: result, ...(planName && { planName }) }
}
