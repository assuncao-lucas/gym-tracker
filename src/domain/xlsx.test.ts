import { describe, expect, it } from 'vitest'
import excelRoutine from './fixtures/excel-routine.xlsx.b64?raw'
import { readXlsx, writeXlsx } from './xlsx'

const buffer = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer

describe('readXlsx', () => {
  it('reads a workbook saved by Excel: shared strings, numbers, formulas, gaps, several sheets', async () => {
    // the file saved by Excel 16, as base64 text
    const file = Uint8Array.from(atob(excelRoutine.replace(/\s/g, '')), (c) => c.charCodeAt(0))
    const sheets = await readXlsx(buffer(file))
    expect(sheets.map((s) => s.name)).toEqual(['Treino A', 'Treino B'])
    const [a, b] = sheets
    expect(a.rows[0]).toEqual(['rotina', 'exercicio', 'series', 'repeticoes', 'carga_kg', 'descanso', 'drop', 'superset', 'observacoes'])
    expect(a.rows[1]).toEqual(['', 'Supino reto', '4', '12/10/8/8', '', '1:30', '', '', 'devagar & controlado'])
    expect(a.rows[2]).toEqual(['', 'Crucifixo', '3', '12', '22.5', '60', 'última'])
    expect(a.rows[3]).toEqual(['', 'Tríceps corda', '3', '15', '', '45', '', 'A'])
    expect(b.rows).toEqual([
      ['exercicio', 'series'],
      ['Agachamento', '4'],
    ])
  })
})

describe('writeXlsx', () => {
  it('writes numbers as numbers', async () => {
    const bytes = writeXlsx([{ name: 'Histórico', rows: [['carga', 'reps'], [82.5, 8]], boldHeader: true }])
    const [sheet] = await readXlsx(buffer(bytes))
    expect(sheet.rows).toEqual([
      ['carga', 'reps'],
      ['82.5', '8'],
    ])
    expect(new TextDecoder().decode(bytes)).toContain('<c r="A2"><v>82.5</v></c>')
  })

  it('writes a workbook that reads back the same', async () => {
    const sheets = [
      { name: 'Treino', rows: [['rotina', 'exercicio'], ['A', 'Supino <reto> & "barra"'], [], ['', 'Ação']], widths: [12, 30] },
      { name: 'Como preencher', rows: [['Uma linha por exercício.']] },
    ]
    const read = await readXlsx(buffer(writeXlsx(sheets)))
    expect(read).toEqual([
      { name: 'Treino', rows: [['rotina', 'exercicio'], ['A', 'Supino <reto> & "barra"'], [], ['', 'Ação']] },
      { name: 'Como preencher', rows: [['Uma linha por exercício.']] },
    ])
  })
})
