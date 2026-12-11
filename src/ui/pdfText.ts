/**
 * The text of a PDF, line by line (pages in order, each line's pieces joined left to right).
 * pdf.js is large, so it is loaded only when a PDF is opened; the legacy build also runs on
 * older iOS Safari.
 */
export async function readPdfLines(data: ArrayBuffer): Promise<string[]> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdfjs.getDocument({ data: new Uint8Array(data) })
  const doc = await task.promise
  try {
    const lines: string[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const content = await (await doc.getPage(n)).getTextContent()
      const rows = new Map<number, { x: number; text: string }[]>()
      for (const item of content.items) {
        if (!('str' in item) || !item.str.trim()) continue
        const y = Math.round(item.transform[5])
        const row = rows.get(y) ?? []
        row.push({ x: item.transform[4], text: item.str })
        rows.set(y, row)
      }
      for (const y of [...rows.keys()].sort((a, b) => b - a)) {
        lines.push(rows.get(y)!.sort((a, b) => a.x - b.x).map((p) => p.text).join(' '))
      }
    }
    return lines
  } finally {
    void task.destroy()
  }
}
