import { describe, expect, it } from 'vitest'
import { toCsv } from './csv'

describe('toCsv', () => {
  it('joins cells and quotes the ones that need it', () => {
    expect(toCsv([['a', 'b;c', 'say "hi"'], [1, 'x\ny', '82,5']], ';')).toBe(
      '﻿a;"b;c";"say ""hi"""\r\n1;"x\ny";82,5\r\n',
    )
    expect(toCsv([['82,5', '1']], ',')).toBe('﻿"82,5",1\r\n')
  })
})
