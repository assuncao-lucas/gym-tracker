/**
 * Hands a file to the user. On a phone this opens the share sheet (Save to Files, iCloud Drive,
 * mail…); elsewhere it downloads. Call it straight from a tap: iOS only allows the share sheet
 * during a user gesture, so the content must be ready before the tap.
 * Resolves to false if the user closed the share sheet without saving.
 */
export async function saveFile(name: string, type: string, content: string | Uint8Array): Promise<boolean> {
  const file = new File([content as BlobPart], name, { type })
  const touch = window.matchMedia('(pointer: coarse)').matches
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return true
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false
      throw e
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
  return true
}

/** "2026-12-10", for file names. */
export function fileDate(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
