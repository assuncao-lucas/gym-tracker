import { describe, expect, it } from 'vitest'
import { copyName } from './copyName'

describe('copyName', () => {
  it('keeps the wanted name when no routine has it', () => {
    expect(copyName('Treino A (cópia)', [{ name: 'Treino A' }])).toBe('Treino A (cópia)')
  })
  it('numbers it when taken, whatever the case', () => {
    expect(copyName('Treino A (cópia)', [{ name: 'Treino A' }, { name: 'treino a (cópia)' }, { name: 'Treino A (cópia) 2' }])).toBe('Treino A (cópia) 3')
  })
})
