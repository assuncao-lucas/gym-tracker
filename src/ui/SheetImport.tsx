import { useRef, useState } from 'react'
import { useAccount } from '../accountContext'
import { toCsv } from '../domain/csv'
import { parseRoutineSheet, parseTable, SHEET_COLUMNS, SHEET_HEADERS, type SheetRoutine } from '../domain/sheetImport'
import { readXlsx, writeXlsx } from '../domain/xlsx'
import { usePrefs } from '../prefsContext'
import { Sheet } from './common'
import { saveFile } from './files'
import type { ImportSource } from './RoutineImport'
import { useToast } from './useToast'

type Problem = 'noHeader' | 'empty' | 'unreadable'

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** Copies text; falls back to a selected text area where the Clipboard API is missing (plain HTTP). */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.append(area)
    area.select()
    area.setSelectionRange(0, text.length)
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  }
}

/** Routines from every sheet that has the template's header; a sheet's name names its routines. */
function routinesFrom(sheets: { name: string; rows: string[][] }[]): SheetRoutine[] | Problem {
  const results = sheets.map((sheet) => ({ sheet, result: parseRoutineSheet(sheet.rows) }))
  const found = results.flatMap(({ sheet, result }) =>
    result.ok ? result.routines.map((r) => (r.name || sheets.length === 1 ? r : { ...r, name: sheet.name })) : [],
  )
  if (found.length) return found
  return results.some(({ result }) => !result.ok && result.reason === 'empty') ? 'empty' : 'noHeader'
}

/**
 * Importing a workout: through the sheet template, filled in by hand or by the user's own AI
 * (copy the instructions, paste its table back), or from an .xlsx/.csv file. The PDF reader for
 * "O Personal Digital" sheets is offered to the admin only.
 */
export function SheetImport({ onImport, onClose }: { onImport(source: ImportSource): void; onClose(): void }) {
  const prefs = usePrefs()
  const { t, lang } = prefs
  const { isAdmin } = useAccount()
  const [text, setText] = useState('')
  const [problem, setProblem] = useState<Problem>()
  const [toast, showToast] = useToast()
  const fileInput = useRef<HTMLInputElement>(null)
  const pdfInput = useRef<HTMLInputElement>(null)

  const headers = SHEET_HEADERS[lang]
  const header = SHEET_COLUMNS.map((c) => headers[c])
  const names = Object.fromEntries(SHEET_COLUMNS.map((c) => [c, headers[c]]))
  const rules = t('sheetImport.rules', names).split('\n')
  const example = t('sheetImport.example').split('\n')

  const prompt = [t('sheetImport.promptIntro'), '', header.join(';'), '', ...rules, '', t('sheetImport.promptEnd'), '```', header.join(';'), ...example, '```', '', t('sheetImport.promptSheet')].join('\n')

  const accept = (result: SheetRoutine[] | Problem) => {
    if (typeof result === 'string') return setProblem(result)
    onImport({ kind: 'sheet', routines: result })
  }

  const readFile = async (file: File) => {
    setProblem(undefined)
    try {
      if (/\.xlsx$/i.test(file.name) || file.type === XLSX_TYPE) accept(routinesFrom(await readXlsx(await file.arrayBuffer())))
      else if (/\.(csv|txt|tsv)$/i.test(file.name) || file.type.startsWith('text/')) accept(routinesFrom([{ name: '', rows: parseTable(await file.text()) }]))
      else setProblem('unreadable')
    } catch {
      setProblem('unreadable')
    }
  }

  const fileName = `${t('sheetImport.templateFile')}`
  const template = {
    xlsx: () =>
      writeXlsx([
        // the template's columns are formatted as Text: Excel keeps "12/10/8" and "1:30" as typed
        { name: t('sheetImport.templateSheet'), rows: [header], widths: [14, 30, 8, 14, 12, 10, 10, 10, 30], textColumns: header.length, boldHeader: true },
        { name: t('sheetImport.howToSheet'), rows: [...rules, '', t('sheetImport.exampleTitle'), header.join(';'), ...example].map((line) => [line]), widths: [120] },
      ]),
    csv: () => toCsv([header], ';'),
  }

  return (
    <Sheet title={t('sheetImport.title')} onClose={onClose}>
      <div className="form sheet-import">
        <p className="muted small">{t('sheetImport.intro')}</p>

        <section className="sheet-import-part">
          <h3>{t('sheetImport.aiTitle')}</h3>
          <ol className="sheet-import-steps small">
            <li>{t('sheetImport.aiStep1')}</li>
            <li>{t('sheetImport.aiStep2')}</li>
          </ol>
          <button className="button" type="button" onClick={() => void copyText(prompt).then((ok) => showToast(t(ok ? 'sheetImport.copied' : 'sheetImport.copyFailed')))}>
            {t('sheetImport.copyPrompt')}
          </button>
          <textarea
            className="sheet-import-paste"
            rows={5}
            value={text}
            placeholder={t('sheetImport.pastePlaceholder')}
            aria-label={t('sheetImport.pastePlaceholder')}
            spellCheck={false}
            onChange={(e) => {
              setText(e.target.value)
              setProblem(undefined)
            }}
          />
          <button className="button primary" type="button" disabled={!text.trim()} onClick={() => accept(routinesFrom([{ name: '', rows: parseTable(text) }]))}>
            {t('sheetImport.read')}
          </button>
        </section>

        <section className="sheet-import-part">
          <h3>{t('sheetImport.fileTitle')}</h3>
          <p className="muted small">{t('sheetImport.fileHint')}</p>
          <div className="sheet-import-row">
            <button className="button small" type="button" onClick={() => void saveFile(`${fileName}.xlsx`, XLSX_TYPE, template.xlsx())}>
              {t('sheetImport.templateXlsx')}
            </button>
            <button className="button small" type="button" onClick={() => void saveFile(`${fileName}.csv`, 'text/csv', template.csv())}>
              {t('sheetImport.templateCsv')}
            </button>
          </div>
          <button className="button primary" type="button" onClick={() => fileInput.current?.click()}>
            {t('sheetImport.chooseFile')}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".xlsx,.csv,.tsv,.txt,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = '' // so the same file can be picked again
              if (file) void readFile(file)
            }}
          />
        </section>

        {problem && (
          <p className="error" role="alert">
            {t(`sheetImport.${problem}`)}
          </p>
        )}

        {isAdmin && (
          <section className="sheet-import-part">
            <button className="button" type="button" onClick={() => pdfInput.current?.click()}>
              {t('sheetImport.pdf')}
            </button>
            <input
              ref={pdfInput}
              type="file"
              accept="application/pdf"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) onImport({ kind: 'pdf', file })
              }}
            />
          </section>
        )}
      </div>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </Sheet>
  )
}
