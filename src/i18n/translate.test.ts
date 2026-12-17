import { describe, expect, it } from 'vitest'
import { BUILTIN_EXERCISES } from '../domain/builtinExercises'
import { en } from './en'
import { es } from './es'
import { fr } from './fr'
import { ptBR } from './ptBR'
import { detectLanguage, exerciseName, findExerciseNamed, findSimilarExercises, normalizeForSearch, translate } from './translate'

describe('translations', () => {
  it.each([['Portuguese', ptBR], ['French', fr], ['Spanish', es]])('%s defines exactly the English keys, none empty', (_, dict) => {
    expect(Object.keys(dict).sort()).toEqual(Object.keys(en).sort())
    for (const [key, value] of Object.entries(dict)) expect(value, key).not.toBe('')
  })

  it.each([['Portuguese', ptBR], ['French', fr], ['Spanish', es]])('%s uses the same placeholders as English', (_, dict) => {
    const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(placeholders(dict[key]), key).toEqual(placeholders(en[key]))
    }
  })

  it('every built-in exercise has a name in every language', () => {
    for (const { key } of BUILTIN_EXERCISES) {
      expect(en).toHaveProperty(`exercise.${key}`)
      expect(ptBR).toHaveProperty(`exercise.${key}`)
      expect(fr).toHaveProperty(`exercise.${key}`)
      expect(es).toHaveProperty(`exercise.${key}`)
    }
  })

  it('built-in exercise keys are unique', () => {
    const keys = BUILTIN_EXERCISES.map((e) => e.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('fills placeholders', () => {
    expect(translate('en', 'workout.record', { set: '80 kg × 8' })).toBe('Est. 10RM record: 80 kg × 8')
    expect(translate('pt-BR', 'workout.record', { set: '80 kg × 8' })).toBe('Recorde de 10RM est.: 80 kg × 8')
    expect(translate('fr', 'workout.record', { set: '80 kg × 8' })).toBe('Record de 10RM estimé\u00a0: 80 kg × 8')
  })
})

describe('detectLanguage', () => {
  it('picks Portuguese for any pt-* language, then French, English otherwise', () => {
    expect(detectLanguage(['pt-BR'])).toBe('pt-BR')
    expect(detectLanguage(['pt-PT', 'en'])).toBe('pt-BR')
    expect(detectLanguage(['en-US', 'pt-BR'])).toBe('pt-BR')
    expect(detectLanguage(['en-US'])).toBe('en')
    expect(detectLanguage(['fr-FR', 'en'])).toBe('fr')
    expect(detectLanguage(['fr-CA', 'pt-BR'])).toBe('pt-BR')
    expect(detectLanguage(['es-AR', 'en'])).toBe('es')
    expect(detectLanguage(['es-ES', 'fr-FR'])).toBe('es')
    expect(detectLanguage(['de-DE'])).toBe('en')
    expect(detectLanguage([])).toBe('en')
  })
})

describe('exercise names', () => {
  it('translates built-in exercises unless the user renamed them', () => {
    expect(exerciseName('pt-BR', { builtinKey: 'benchPress' })).toBe('Supino reto com barra')
    expect(exerciseName('en', { builtinKey: 'benchPress' })).toBe('Bench Press')
    expect(exerciseName('en', { builtinKey: 'benchPress', name: 'Supino' })).toBe('Supino')
    expect(exerciseName('en', { name: 'Smith Squat' })).toBe('Smith Squat')
  })

  it('search normalization ignores case and accents', () => {
    expect(normalizeForSearch('  Elevação Pélvica ')).toBe('elevacao pelvica')
  })

  it('finds duplicates in either language, ignoring case and accents', () => {
    const list = [
      { id: 'a', builtinKey: 'benchPress' },
      { id: 'b', name: 'Smith Squat' },
    ]
    expect(findExerciseNamed(list, 'bench press')?.id).toBe('a')
    expect(findExerciseNamed(list, 'SUPINO RETO COM BARRA')?.id).toBe('a')
    expect(findExerciseNamed(list, 'smith squat')?.id).toBe('b')
    expect(findExerciseNamed(list, 'smith squat', 'b')).toBeUndefined()
    expect(findExerciseNamed(list, 'Leg Press')).toBeUndefined()
  })

  it('finds similar exercises in any language, closest first', () => {
    const list = [
      { id: 'a', builtinKey: 'benchPress' },
      { id: 'b', name: 'Supino reto barra' },
      { id: 'c', name: 'Supino reto com halteres' },
      { id: 'd', name: 'Puxada frente' },
    ]
    expect(findSimilarExercises(list, ['Supino reto com barras']).map((e) => e.id)).toEqual(['a', 'b'])
    expect(findSimilarExercises(list, ['bench presss']).map((e) => e.id)).toEqual(['a'])
    expect(findSimilarExercises(list, ['Supino reto barra'], new Set(['b'])).map((e) => e.id)).toEqual(['a'])
    expect(findSimilarExercises(list, ['Agachamento livre'])).toEqual([])
    // a word more or less comes after the near-identical names
    expect(findSimilarExercises(list, ['Supino reto']).map((e) => e.id)).toEqual(['a', 'b', 'c'])
  })
})
