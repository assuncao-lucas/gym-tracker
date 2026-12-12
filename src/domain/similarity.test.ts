import { describe, expect, it } from 'vitest'
import { editDistance, nameDifference, nameOverlap, nameWords } from './similarity'

describe('nameWords', () => {
  it('drops accents, punctuation and little words', () => {
    expect(nameWords('Supino reto com barra')).toEqual(['supino', 'reto', 'barra'])
    expect(nameWords('Développé couché à la barre')).toEqual(['developpe', 'couche', 'barre'])
    expect(nameWords('Leg press 45°')).toEqual(['leg', 'press', '45'])
  })

  it('keeps the little words when there is nothing else', () => {
    expect(nameWords('De')).toEqual(['de'])
  })
})

describe('editDistance', () => {
  it('counts single-letter edits', () => {
    expect(editDistance('remada', 'remada')).toBe(0)
    expect(editDistance('remada', 'remadas')).toBe(1)
    expect(editDistance('supino', 'supnio')).toBe(2)
  })
})

describe('nameDifference', () => {
  const similar = (a: string, b: string) => nameDifference(a, b) !== undefined

  it('finds the same exercise written differently', () => {
    expect(nameDifference('Supino reto barra', 'Supino reto com barra')).toBe(0)
    expect(nameDifference('Barra supino reto', 'supino reto barra')).toBe(0)
    expect(similar('Rosca direta', 'Rosca diretta')).toBe(true)
    expect(similar('Supino com halter', 'Supino com halteres')).toBe(true)
    expect(similar('Legpress', 'Leg press')).toBe(true)
    expect(similar('Agachamneto', 'Agachamento')).toBe(true)
    expect(similar('Cadeira extensora', 'Cadeira extensora.')).toBe(true)
  })

  it('keeps different exercises apart', () => {
    expect(similar('Supino reto com barra', 'Supino reto com halteres')).toBe(false)
    expect(similar('Supino reto', 'Supino inclinado')).toBe(false)
    expect(similar('Leg press 45', 'Leg press 90')).toBe(false)
    expect(similar('Remada', 'Remada curvada')).toBe(false)
    expect(similar('Puxada frente', 'Puxada frente aberta')).toBe(false)
    expect(similar('Rosca Scott', 'Rosca Scott na máquina')).toBe(false)
    expect(similar('Rosca direta', 'Rosca martelo')).toBe(false)
    expect(similar('Agachamento', 'Levantamento terra')).toBe(false)
    expect(similar('Supino reto com barras', 'Remo con barra')).toBe(false)
    expect(similar('Rosca alternada', 'Rosca alternado')).toBe(true)
  })

  it('ranks closer names lower', () => {
    expect(nameDifference('Puxada frente', 'Puxada frente')).toBe(0)
    expect(nameDifference('Puxada frente', 'Frente puxada')!).toBeLessThan(nameDifference('Puxada frente', 'Puxada frentes')!)
  })
})

describe('nameOverlap', () => {
  it('finds names with words more or less', () => {
    expect(nameOverlap('Rosca', 'Rosca direta')).toBe(1)
    expect(nameOverlap('Rosca direta pegada fechada', 'Rosca direta')).toBe(2)
    expect(nameOverlap('Roscas', 'Rosca Scott na máquina')).toBe(3)
  })

  it('needs one word spelled the same, and a different number of words', () => {
    expect(nameOverlap('Rosca direta', 'Rosca direta')).toBeUndefined()
    expect(nameOverlap('Remada', 'Supino reto')).toBeUndefined()
  })
})
