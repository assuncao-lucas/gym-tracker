import { describe, expect, it } from 'vitest'
import { parseRest, parseRoutineSheet, parseTable } from './sheetImport'

describe('parseTable', () => {
  it('reads semicolon CSV with quoted cells and a byte-order mark', () => {
    expect(parseTable('﻿rotina;exercicio;observacoes\r\nA;Supino;"devagar; 2"" na descida"\r\n')).toEqual([
      ['rotina', 'exercicio', 'observacoes'],
      ['A', 'Supino', 'devagar; 2" na descida'],
    ])
  })

  it('picks the separator the header uses: comma or tab', () => {
    expect(parseTable('a,b,c\n1,"2,5",3')).toEqual([
      ['a', 'b', 'c'],
      ['1', '2,5', '3'],
    ])
    expect(parseTable('a\tb\n1\t2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ])
  })

  it('reads a Markdown table inside a code fence', () => {
    const text = '```\n| rotina | exercicio |\n|---|:---:|\n| A | Supino |\n```'
    expect(parseTable(text)).toEqual([
      ['rotina', 'exercicio'],
      ['A', 'Supino'],
    ])
  })
})

describe('parseRest', () => {
  it('understands seconds and minutes in several ways', () => {
    expect(parseRest('90')).toBe(90)
    expect(parseRest('90s')).toBe(90)
    expect(parseRest('1:30')).toBe(90)
    expect(parseRest('1min')).toBe(60)
    expect(parseRest('1 min 30 s')).toBe(90)
    expect(parseRest("2'")).toBe(120)
    expect(parseRest('')).toBeUndefined()
    expect(parseRest('pouco')).toBeUndefined()
  })
})

describe('parseRoutineSheet', () => {
  const header = ['rotina', 'exercicio', 'series', 'repeticoes', 'carga_kg', 'descanso', 'drop', 'superset', 'observacoes']

  it('groups rows into routines and reads every column', () => {
    const result = parseRoutineSheet([
      header,
      ['Treino A', 'Supino reto', '4', '12/10/8/8', '40/45/50/50', '90', '', '', ''],
      ['Treino A', 'Crucifixo', '3', '12', '14', '1:00', 'última', '', ''],
      ['Treino A', 'Tríceps corda', '3', '15', '', '45', '', 'A', ''],
      ['Treino A', 'Tríceps francês', '3', '12', '', '60', '', 'a', ''],
      ['Treino B', 'Agachamento', '4', '8-12', '22,5', '2min', '2 todas', '', 'descer até 90°'],
      ['', 'Panturrilha', '', '10+drop', '', '', '', '', ''],
    ])
    expect(result).toEqual({
      ok: true,
      routines: [
        {
          name: 'Treino A',
          items: [
            { name: 'Supino reto', target: { sets: 4, repsPlan: [12, 10, 8, 8], weightsPlan: [40, 45, 50, 50], restSeconds: 90 } },
            { name: 'Crucifixo', target: { sets: 3, reps: '12', weightsPlan: [14], restSeconds: 60, drops: 1 } },
            { name: 'Tríceps corda', target: { sets: 3, reps: '15', restSeconds: 45 } },
            { name: 'Tríceps francês', target: { sets: 3, reps: '12', restSeconds: 60 } },
          ],
          supersets: [[2, 3]],
        },
        {
          name: 'Treino B',
          items: [
            { name: 'Agachamento', target: { sets: 4, reps: '8-12', weightsPlan: [22.5], restSeconds: 120, drops: 2, dropsOn: 'each', notes: 'descer até 90°' } },
            { name: 'Panturrilha', target: { reps: '10+drop' } },
          ],
          supersets: [],
        },
      ],
    })
  })

  it('accepts headers in other languages and orders, with units, after title rows', () => {
    const result = parseRoutineSheet([
      ['My program'],
      ['Exercise', 'Weight (kg)', 'Sets', 'Reps', 'Rest (s)', 'Notes'],
      ['Bench press', '60', '3', '10', '120', 'slow'],
    ])
    expect(result).toEqual({
      ok: true,
      routines: [{ name: '', items: [{ name: 'Bench press', target: { sets: 3, reps: '10', weightsPlan: [60], restSeconds: 120, notes: 'slow' } }], supersets: [] }],
    })
  })

  it('takes the number of sets from a per-set list when the sets are missing', () => {
    const result = parseRoutineSheet([['ejercicio', 'repeticiones'], ['Remo', '12/10/8']])
    expect(result.ok && result.routines[0].items[0].target).toEqual({ sets: 3, repsPlan: [12, 10, 8] })
  })

  it('reads a rest Excel turned into a time of day ("1:30" = 1 h 30, a fraction of a day) as m:ss', () => {
    const result = parseRoutineSheet([['exercicio', 'descanso'], ['Remada', '0.0625']])
    expect(result.ok && result.routines[0].items[0].target).toEqual({ restSeconds: 90 })
  })

  it('reads the plan a whole sheet makes up, from its plan column', () => {
    const result = parseRoutineSheet([
      ['ficha', ...header],
      ['', 'Treino A', 'Supino reto', '4'],
      ['Hipertrofia', 'Treino A', 'Crucifixo', '3'],
      ['Outra', 'Treino B', 'Agachamento', '4'],
    ])
    expect(result.ok && result.planName).toBe('Hipertrofia')
    expect(result.ok && result.routines.map((r) => r.name)).toEqual(['Treino A', 'Treino B'])
    // no plan column, or an empty one: no plan
    expect(parseRoutineSheet([header, ['Treino A', 'Supino reto', '4']])).not.toHaveProperty('planName')
    expect(parseRoutineSheet([['plan', ...header], ['', 'A', 'Supino reto', '4']])).not.toHaveProperty('planName')
  })

  it('says why nothing was read', () => {
    expect(parseRoutineSheet([['a', 'b'], ['1', '2']])).toEqual({ ok: false, reason: 'noHeader' })
    expect(parseRoutineSheet([header, ['A', '', '3']])).toEqual({ ok: false, reason: 'empty' })
  })
})
