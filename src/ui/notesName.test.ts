import { describe, expect, it } from 'vitest'
import { shortName } from './notesName'

describe('shortName', () => {
  it('keeps a name that fits', () => {
    expect(shortName('Supino reto com barra')).toBe('Supino reto com barra')
  })
  it('cuts a long name after a whole word', () => {
    expect(shortName('Supino inclinado com halteres na máquina')).toBe('Supino inclinado com…')
  })
  it('cuts inside a long word when no word ends far enough in', () => {
    expect(shortName('Abcdefghijklmnopqrstuvwxyz abc', 10)).toBe('Abcdefghi…')
  })
  it('drops punctuation left at the cut', () => {
    expect(shortName('Remada baixa, pegada neutra aberta', 16)).toBe('Remada baixa…')
  })
})
