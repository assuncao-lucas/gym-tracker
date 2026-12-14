import { exerciseName, LANGUAGES, normalizeForSearch } from '../i18n/translate'
import type { Exercise, ExerciseTarget, MuscleGroup } from './types'

/** One exercise as a trainer's sheet prescribes it. */
export interface ImportedItem {
  name: string
  target: ExerciseTarget
}

export interface ImportedRoutine {
  name: string
  items: ImportedItem[]
}

const SETS = /^s[ée]ries?\s*:\s*(\d+)/i
const FIELD = /^(repeti[çc][ãa]o|repeti[çc][õo]es|velocidade|descanso|dura[çc][ãa]o|obs)\s*:\s*(.*)$/i
/** "Conjugado com Crucifixo…": done in turn with that exercise (a superset). */
const PAIRED = /^conjugad[oa]s?\s+com\s+(.+)$/i
const FOOTER = /^baixe o aplicativo/i
const HEADER = /^(data\/hora|exerc[íi]cios)\b/i

/**
 * Reads the text of a routine exported by "O Personal Digital": a title line, then one block per
 * exercise — its name, "Series: 3", "Repetição: 12", "Velocidade: Moderado", "Descanso: 01:00", an
 * optional "Obs: …" that may run over several lines, and an optional "Conjugado com ‹exercise›"
 * (a superset with that exercise, above or below it; see pairSupersets). Returns null when no
 * exercise is found.
 */
export function parseRoutineText(lines: readonly string[]): (ImportedRoutine & { supersets: number[][] }) | null {
  const text = lines.map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l && !FOOTER.test(l))
  const starts = text.flatMap((line, i) => (i > 0 && SETS.test(line) ? [i - 1] : []))
  if (starts.length === 0) return null

  // for each item, the name of the exercise it is done in turn with
  const pairedWith: (string | undefined)[] = []
  const items = starts.map((start, n): ImportedItem => {
    const end = n + 1 < starts.length ? starts[n + 1] : text.length
    const target: ExerciseTarget = { sets: Number(SETS.exec(text[start + 1])![1]) }
    const notes: string[] = []
    let inNotes = false
    for (const line of text.slice(start + 2, end)) {
      const paired = PAIRED.exec(line)
      if (paired) {
        pairedWith[n] = paired[1]
        inNotes = false
        continue
      }
      const field = FIELD.exec(line)
      if (!field) {
        // a continuation of "Obs:": a lower-case start continues the sentence, anything else is a new line
        if (inNotes && notes.length) notes[notes.length - 1] += /^\p{Ll}/u.test(line) ? ` ${line}` : `\n${line}`
        continue
      }
      const [, label, value] = field
      const key = normalizeForSearch(label)
      inNotes = key === 'obs'
      if (key.startsWith('repeti')) {
        if (value && !/^observa/i.test(normalizeForSearch(value))) target.reps = value
      } else if (key === 'descanso') {
        const rest = /^(\d{1,2}):(\d{2})$/.exec(value)
        if (rest) target.restSeconds = Number(rest[1]) * 60 + Number(rest[2])
      } else if (key.startsWith('dura')) {
        if (value) notes.push(`${label}: ${value}`)
      } else if (key === 'velocidade') {
        if (value && normalizeForSearch(value) !== 'moderado') notes.push(`${label}: ${value}`)
      } else if (value) {
        notes.push(value)
      }
    }
    if (notes.length) target.notes = notes.join('\n')
    return { name: text[start], target }
  })

  const title = text[0] && !SETS.test(text[1] ?? '') && !HEADER.test(text[0]) ? text[0] : ''
  return { name: title, ...pairSupersets(items, pairedWith) }
}

/**
 * Supersets from "Conjugado com" lines: each item that names a partner is done first, the partner
 * right after it (the sheet gives the first one a rest of a second or so: the rest comes after the
 * round), wherever the partner was. Pairs that share an exercise make one longer superset. Names
 * that match no other item are left alone.
 */
export function pairSupersets(items: readonly ImportedItem[], pairedWith: readonly (string | undefined)[]): { items: ImportedItem[]; supersets: number[][] } {
  const byName = new Map(items.map((item, i) => [key(item.name), i]))
  // next[i]: the item done right after item i in its superset
  const next = new Map<number, number>()
  const hasPrevious = new Set<number>()
  pairedWith.forEach((name, i) => {
    const j = name === undefined ? undefined : byName.get(key(name))
    if (j === undefined || j === i || next.has(i) || hasPrevious.has(j)) return
    // no loops: j must not already lead back to i
    for (let k: number | undefined = j; k !== undefined; k = next.get(k)) if (k === i) return
    next.set(i, j)
    hasPrevious.add(j)
  })
  const order: number[] = []
  const supersets: number[][] = []
  const placed = new Set<number>()
  items.forEach((_, i) => {
    if (placed.has(i)) return
    // the run this item belongs to, from its first exercise
    let head = i
    while (hasPrevious.has(head)) head = [...next].find(([, to]) => to === head)![0]
    const run: number[] = []
    for (let k: number | undefined = head; k !== undefined && !placed.has(k); k = next.get(k)) {
      run.push(k)
      placed.add(k)
    }
    if (run.length > 1) supersets.push(run.map((_, r) => order.length + r))
    order.push(...run)
  })
  const inRun = new Set(supersets.flatMap((run) => run.slice(0, -1)))
  return {
    items: order.map((i, at) => {
      const item = items[i]
      // the near-zero rest before the partner is not a rest
      if (inRun.has(at) && (item.target.restSeconds ?? 0) <= 5) {
        const { restSeconds: _r, ...target } = item.target
        return { ...item, target }
      }
      return item
    }),
    supersets,
  }
}

const key = (name: string) => normalizeForSearch(name).replace(/\s+/g, ' ')

/** Names trainers use for built-in exercises, where they differ from ours. */
const ALIASES: Record<string, string> = {
  'rosca direta com barra w': 'ezBarCurl',
  'rosca scott biceps na maquina': 'machinePreacherCurl',
  'rosca direta com halter no banco inclinado': 'inclineDumbbellCurl',
  'triceps testa na polia com barra': 'cableSkullCrusher',
  'triceps frances com corda na polia': 'cableOverheadTricepsExtension',
  'sentadilha panturrilha': 'seatedCalfRaise',
}

/** The exercise a sheet's name refers to: a known alias, then the same name in any language. */
export function matchExercise<E extends Pick<Exercise, 'id' | 'name' | 'builtinKey' | 'archived'>>(
  exercises: readonly E[],
  name: string,
): E | undefined {
  const alias = ALIASES[key(name)]
  const active = exercises.filter((e) => !e.archived)
  if (alias) {
    const builtin = active.find((e) => e.builtinKey === alias)
    if (builtin) return builtin
  }
  const wanted = key(name)
  return active.find((e) => LANGUAGES.some((lang) => key(exerciseName(lang, e)) === wanted))
}

/** Words that give away the muscle group, checked in this order (specific phrases first). */
const GROUP_WORDS: [MuscleGroup, RegExp][] = [
  ['arms', /\b(rosca|biceps|triceps|curl|antebraco|punho|supino fechado)\b/],
  ['shoulders', /\b(desenvolvimento|elevacao (lateral|frontal)|crucifixo inverso|voador inverso|remada alta|face ?pull|ombros?|deltoides?|arnold)\b/],
  ['core', /\b(abdominal|abdomen|abdominais|prancha|crunch|obliquos?|infra)\b/],
  ['legs', /\b(panturrilha|gemeos|agachamento|leg ?press|cadeira|mesa flexora|flexora|extensora|stiff|gluteos?|afundo|passada|avanco|hack|abdutora|adutora|elevacao pelvica|pelvica|bulgaro|terra sumo)\b/],
  ['chest', /\b(supino|crucifixo|voador|peck ?deck|peitoral|cross ?over|flexao)\b/],
  ['back', /\b(remada|puxada|pulldown|pull ?down|barra fixa|serrote|pulley|encolhimento|levantamento terra|dorsal|graviton)\b/],
]

/** A best guess of the muscle group from an exercise's (Portuguese) name. */
export function guessMuscleGroup(name: string): MuscleGroup {
  const text = key(name)
  return GROUP_WORDS.find(([, words]) => words.test(text))?.[0] ?? 'other'
}

/** A rest time as m:ss: 90 → "1:30". */
export function restLabel(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/**
 * The reps of a ladder method, "Método 3/7": 3, 4, 5, 6 and 7 reps with 10 s between them, all
 * counted as one set. Null for anything else.
 */
export function ladderSteps(reps: string | undefined): number[] | null {
  const m = /^m[ée]todo\s*(\d+)\s*\/\s*(\d+)$/i.exec((reps ?? '').trim())
  if (!m) return null
  const [from, to] = [Number(m[1]), Number(m[2])]
  if (from < 1 || to <= from || to - from > 20) return null
  return Array.from({ length: to - from + 1 }, (_, i) => from + i)
}

/**
 * The planned reps of each set: the leading number of the prescribed reps ("10+drop" → 10), else
 * a ladder's total ("Método 3/7" → 3+4+5+6+7 = 25), else the trainer's per-set scheme in the notes ("1x10", "1x8", "1x6 + 2 drop" → 10, 8, 6; "7x10 a 12"
 * → seven sets of 10), else 0. Has `count` entries; a short scheme repeats its last value.
 */
export function plannedReps(target: ExerciseTarget | undefined, count = target?.sets ?? 1): number[] {
  const fixed = /^\s*(\d+)/.exec(target?.reps ?? '')
  const ladder = ladderSteps(target?.reps)
  let scheme: number[] = fixed ? [Number(fixed[1])] : ladder ? [ladder.reduce((a, b) => a + b, 0)] : []
  if (!fixed && !ladder) {
    for (const line of (target?.notes ?? '').split('\n')) {
      const m = /^\s*(\d+)\s*[x×]\s*(\d+)/i.exec(line)
      if (m) scheme.push(...Array<number>(Math.min(Number(m[1]), 50)).fill(Number(m[2])))
    }
  }
  if (scheme.length === 0) scheme = [0]
  return Array.from({ length: count }, (_, i) => scheme[Math.min(i, scheme.length - 1)])
}

/** A prescription without empty fields; undefined when nothing is left. */
export function cleanTarget(target: ExerciseTarget): ExerciseTarget | undefined {
  const clean: ExerciseTarget = {}
  if (target.sets) clean.sets = target.sets
  if (target.reps?.trim()) clean.reps = target.reps.trim()
  if (target.restSeconds !== undefined) clean.restSeconds = target.restSeconds
  if (target.notes?.trim()) clean.notes = target.notes.trim()
  if (target.drops !== undefined) clean.drops = target.drops
  if (target.dropsOn === 'each') clean.dropsOn = 'each'
  for (const key of ['repsPlan', 'weightsPlan'] as const) {
    const plan = target[key]
    if (plan?.some((n) => n > 0)) clean[key] = plan.length > 1 && target.sets ? plan.slice(0, target.sets) : [...plan]
  }
  return Object.keys(clean).length ? clean : undefined
}

/**
 * How many drop sets follow the last set: the prescription's own number, else what its reps or
 * notes say ("10+drop" → 1, "1x6 + 2 drop" → 2), else none.
 */
export function plannedDrops(target: ExerciseTarget | undefined): number {
  if (target?.drops !== undefined) return target.drops
  for (const text of [target?.reps, ...(target?.notes ?? '').split('\n').reverse()]) {
    const m = /(?:(\d+)\s*)?drops?\b/i.exec(text ?? '')
    if (m) return Math.min(10, Number(m[1] ?? 1))
  }
  return 0
}

/** A planned number for set i (0-based): the one for every set, or set i's own; 0 when not planned. */
export function planFor(plan: readonly number[] | undefined, i: number): number {
  if (!plan?.length) return 0
  return plan.length === 1 ? plan[0] : (plan[i] ?? 0)
}
