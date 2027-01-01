import { describe, expect, it } from 'vitest'
import { BUILTIN_EXERCISES } from './builtinExercises'
import { cleanTarget, guessMuscleGroup, ladderSteps, matchExercise, plannedReps, restLabel, type ImportedItem } from './routineImport'
import type { Exercise } from './types'

/** The exercises of a real trainer's sheet, as prescribed there (names, sets, reps, rest, notes). */
const ITEMS: ImportedItem[] = [
  { name: 'Rosca Direta Com Barra W', target: { sets: 3, restSeconds: 160, notes: '1x10\n1x8\n1x6 + 2 drop' } },
  { name: 'Rosca Scott bíceps na máquina', target: { sets: 3, reps: 'Método 3/7', restSeconds: 60 } },
  { name: 'Rosca martelo na polia', target: { sets: 3, reps: '12', restSeconds: 60 } },
  { name: 'Rosca direta com halter no banco inclinado', target: { sets: 7, reps: 'FST7', restSeconds: 30, notes: '7x10 a 12 repetições com intervalo de 30 segundos alongando o músculo' } },
  { name: 'Tríceps Testa Na Polia Com Barra', target: { sets: 4, restSeconds: 60, notes: '1x15+10 parciais\n1x10+10 parciais\n1x8+10 parciais\n1x6+2 drop set + 10 parciais' } },
  { name: 'Tríceps francês com corda na polia', target: { sets: 3, reps: '10+drop', restSeconds: 60 } },
  { name: 'Tríceps Na Polia Com Corda', target: { sets: 7, reps: '12', restSeconds: 30, notes: '7x10 a 12 repetições com intervalo de 30 segundos alongando o músculo' } },
  { name: 'Sentadilha Panturrilha', target: { sets: 4, restSeconds: 60, notes: '1x20\n1x15\n1x12\n1x10+ 2 rest pause (10 segundos entre)' } },
]

describe('matchExercise', () => {
  const exercises: Exercise[] = [
    ...BUILTIN_EXERCISES.map(({ key, muscleGroup }) => ({ id: key, builtinKey: key, muscleGroup, createdAt: 0, updatedAt: 0 })),
    { id: 'mine', name: 'Puxada triângulo', muscleGroup: 'back', createdAt: 0, updatedAt: 0 },
  ]

  it('maps every exercise of the sheet to the catalogue', () => {
    const ids = ITEMS.map((i) => matchExercise(exercises, i.name)?.id)
    expect(ids).toEqual([
      'ezBarCurl',
      'machinePreacherCurl',
      'cableHammerCurl',
      'inclineDumbbellCurl',
      'cableSkullCrusher',
      'cableOverheadTricepsExtension',
      'ropePushdown',
      'seatedCalfRaise',
    ])
  })

  it('matches names in any language and custom exercises, ignoring case and accents', () => {
    expect(matchExercise(exercises, 'bench press')?.id).toBe('benchPress')
    expect(matchExercise(exercises, 'PUXADA  TRIANGULO')?.id).toBe('mine')
    expect(matchExercise(exercises, 'Voador articulado')).toBeUndefined()
  })
})

describe('guessMuscleGroup', () => {
  it.each([
    ['Rosca concentrada', 'arms'],
    ['Tríceps coice', 'arms'],
    ['Elevação lateral na polia', 'shoulders'],
    ['Crucifixo inverso', 'shoulders'],
    ['Remada alta', 'shoulders'],
    ['Abdominal infra', 'core'],
    ['Cadeira extensora', 'legs'],
    ['Elevação pélvica', 'legs'],
    ['Supino declinado', 'chest'],
    ['Voador articulado', 'chest'],
    ['Puxada aberta', 'back'],
    ['Burpee', 'other'],
  ] as const)('%s → %s', (name, group) => {
    expect(guessMuscleGroup(name)).toBe(group)
  })
})

describe('prescription helpers', () => {
  it('formats rest and reads planned reps', () => {
    expect(restLabel(160)).toBe('2:40')
    expect(restLabel(30)).toBe('0:30')
    expect(plannedReps({ sets: 3, reps: '10+drop' })).toEqual([10, 10, 10])
    expect(plannedReps({ sets: 2, reps: 'Método 3/7' })).toEqual([25, 25])
    expect(plannedReps({ sets: 1, reps: 'Método 7/3' })).toEqual([0])
    expect(ladderSteps('metodo 2/5')).toEqual([2, 3, 4, 5])
    expect(ladderSteps('3/7')).toBeNull()
    expect(plannedReps(undefined)).toEqual([0])
  })

  it('reads per-set reps from the notes of every exercise of the sheet', () => {
    const reps = ITEMS.map((i) => plannedReps(i.target))
    expect(reps).toEqual([
      [10, 8, 6],
      [25, 25, 25], // "Método 3/7": 3+4+5+6+7 per set
      [12, 12, 12],
      [10, 10, 10, 10, 10, 10, 10], // FST7, "7x10 a 12"
      [15, 10, 8, 6],
      [10, 10, 10],
      [12, 12, 12, 12, 12, 12, 12],
      [20, 15, 12, 10],
    ])
    expect(plannedReps({ sets: 4, notes: '1x12\n1x10' })).toEqual([12, 10, 10, 10])
  })
})

describe('cleanTarget', () => {
  it('drops empty fields, and an empty prescription altogether', () => {
    expect(cleanTarget({ sets: 3, reps: ' 12 ', notes: '  ', restSeconds: 0 })).toEqual({ sets: 3, reps: '12', restSeconds: 0 })
    expect(cleanTarget({ reps: '', notes: '' })).toBeUndefined()
  })
})

describe('plannedDrops', () => {
  it('reads drops from the prescription, its reps or its notes', async () => {
    const { plannedDrops } = await import('./routineImport')
    expect(plannedDrops(undefined)).toBe(0)
    expect(plannedDrops({ reps: '12' })).toBe(0)
    expect(plannedDrops({ reps: '10+drop' })).toBe(1)
    expect(plannedDrops({ notes: '1x10\n1x8\n1x6 + 2 drop' })).toBe(2)
    expect(plannedDrops({ notes: '1x6+2 drop set + 10 parciais' })).toBe(2)
    expect(plannedDrops({ reps: '10+drop', drops: 0 })).toBe(0)
    expect(plannedDrops({ drops: 3 })).toBe(3)
  })
})
