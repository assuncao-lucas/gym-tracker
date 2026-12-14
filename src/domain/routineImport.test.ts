import { describe, expect, it } from 'vitest'
import { BUILTIN_EXERCISES } from './builtinExercises'
import { cleanTarget, guessMuscleGroup, ladderSteps, matchExercise, parseRoutineText, plannedReps, restLabel } from './routineImport'
import type { Exercise } from './types'

/** The text lines of a real sheet from "O Personal Digital" (both pages). */
const SHEET = `Treino E (Braço e panturrilha)
Data/Hora: 07/12/2026 - 13:46
Exercicios
Rosca Direta Com Barra W
Series: 3
Repetição: Observações
Velocidade: Moderado
Descanso: 02:40
Obs: 1x10
1x8
1x6 + 2 drop
Rosca Scott bíceps na máquina
Series: 3
Repetição: Método 3/7
Velocidade: Moderado
Descanso: 01:00
Rosca martelo na polia
Series: 3
Repetição: 12
Velocidade: Moderado
Descanso: 01:00
Rosca direta com halter no banco inclinado
Series: 7
Repetição: FST7
Velocidade: Moderado
Descanso: 00:30
Obs: 7x10 a 12 repetições com intervalo de 30 segundos
alongando o músculo
Tríceps Testa Na Polia Com Barra
Series: 4
Repetição: Observações
Velocidade: Moderado
Descanso: 01:00
Obs: 1x15+10 parciais
1x10+10 parciais
1x8+10 parciais
1x6+2 drop set + 10 parciais
Tríceps francês com corda na polia
Series: 3
Repetição: 10+drop
Velocidade: Moderado
Descanso: 01:00
Tríceps Na Polia Com Corda
Series: 7
Repetição: 12
Velocidade: Moderado
Descanso: 00:30
Obs: 7x10 a 12 repetições com intervalo de 30 segundos
alongando o músculo
Baixe o aplicativo O Personal Digital para ter acesso à esse treino de modo interativo.
Sentadilha Panturrilha
Series: 4
Repetição: Observações
Velocidade: Moderado
Descanso: 01:00
Obs: 1x20
1x15
1x12
1x10+ 2 rest pause (10 segundos entre)
Baixe o aplicativo O Personal Digital para ter acesso à esse treino de modo interativo.`.split('\n')

describe('supersets in a trainer sheet ("Conjugado com")', () => {
  const block = (name: string, rest: string, ...extra: string[]) => [name, 'Series: 3', 'Repetição: 10', 'Velocidade: Moderado', `Descanso: ${rest}`, ...extra]
  const r = parseRoutineText([
    'Treino X',
    ...block('Exercício A', '01:00'),
    ...block('Exercício B', '01:00'),
    ...block('Exercício C', '00:01', 'Conjugado com Exercício B'), // its partner is above it
    ...block('Exercício D', '01:00'),
    'Exercício E',
    'Series: 3',
    'Duração: 01:30',
    'Descanso: 00:01',
    'Conjugado com Exercício F', // its partner is below it, on the next page
    'Baixe o aplicativo O Personal Digital para ter acesso à esse treino de modo interativo.',
    ...block('Exercício F', '01:00'),
  ])!

  it('puts each pair together, the one that names its partner first', () => {
    expect(r.items.map((i) => i.name)).toEqual(['Exercício A', 'Exercício C', 'Exercício B', 'Exercício D', 'Exercício E', 'Exercício F'])
    expect(r.supersets).toEqual([
      [1, 2],
      [4, 5],
    ])
  })

  it('drops the near-zero rest before the partner and keeps the round rest', () => {
    expect(r.items[1].target.restSeconds).toBeUndefined()
    expect(r.items[2].target.restSeconds).toBe(60)
    expect(r.items[4].target).toEqual({ sets: 3, notes: 'Duração: 01:30' })
  })

  it('ignores a partner that is not on the sheet', () => {
    const lone = parseRoutineText(['Treino', ...block('A', '00:01', 'Conjugado com Z'), ...block('B', '01:00')])!
    expect(lone.supersets).toEqual([])
    expect(lone.items.map((i) => i.name)).toEqual(['A', 'B'])
  })
})

describe('parseRoutineText', () => {
  const routine = parseRoutineText(SHEET)!

  it('reads the title and every exercise, across pages', () => {
    expect(routine.name).toBe('Treino E (Braço e panturrilha)')
    expect(routine.items.map((i) => i.name)).toEqual([
      'Rosca Direta Com Barra W',
      'Rosca Scott bíceps na máquina',
      'Rosca martelo na polia',
      'Rosca direta com halter no banco inclinado',
      'Tríceps Testa Na Polia Com Barra',
      'Tríceps francês com corda na polia',
      'Tríceps Na Polia Com Corda',
      'Sentadilha Panturrilha',
    ])
  })

  it('reads sets, reps, rest and notes', () => {
    expect(routine.items[0].target).toEqual({ sets: 3, restSeconds: 160, notes: '1x10\n1x8\n1x6 + 2 drop' })
    expect(routine.items[1].target).toEqual({ sets: 3, reps: 'Método 3/7', restSeconds: 60 })
    expect(routine.items[2].target).toEqual({ sets: 3, reps: '12', restSeconds: 60 })
    expect(routine.items[3].target).toEqual({
      sets: 7,
      reps: 'FST7',
      restSeconds: 30,
      notes: '7x10 a 12 repetições com intervalo de 30 segundos alongando o músculo',
    })
    expect(routine.items[7].target.notes).toBe('1x20\n1x15\n1x12\n1x10+ 2 rest pause (10 segundos entre)')
  })

  it('keeps a speed other than moderate', () => {
    const r = parseRoutineText(['Treino', 'Supino', 'Series: 3', 'Velocidade: Lenta', 'Descanso: 1:30'])!
    expect(r.items[0].target).toEqual({ sets: 3, restSeconds: 90, notes: 'Velocidade: Lenta' })
  })

  it('finds nothing in an unrelated text', () => {
    expect(parseRoutineText(['Fatura', 'Total: 10,00'])).toBeNull()
  })
})

describe('matchExercise', () => {
  const exercises: Exercise[] = [
    ...BUILTIN_EXERCISES.map(({ key, muscleGroup }) => ({ id: key, builtinKey: key, muscleGroup, createdAt: 0, updatedAt: 0 })),
    { id: 'mine', name: 'Puxada triângulo', muscleGroup: 'back', createdAt: 0, updatedAt: 0 },
  ]

  it('maps every exercise of the sheet to the catalogue', () => {
    const ids = parseRoutineText(SHEET)!.items.map((i) => matchExercise(exercises, i.name)?.id)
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
    const reps = parseRoutineText(SHEET)!.items.map((i) => plannedReps(i.target))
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
