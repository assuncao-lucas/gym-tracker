import { useState, type ReactNode } from 'react'
import type { Exercise, Routine } from '../domain/types'
import { DeleteRoutineSheet, RoutineEditor } from './RoutineEditor'
import { RoutineDetails } from './RoutineDetails'
import { RoutineImport, type ImportSource } from './RoutineImport'
import { SheetImport } from './SheetImport'

/** What opens the routine sheets, and the sheets themselves (render `sheets` once). */
export interface RoutineSheets {
  /** The import sheet (template, AI table, file), then the review of what it read. */
  openImport(): void
  openNew(): void
  /** A routine's summary, with Start (when given), Edit and Delete. */
  open(routine: Routine): void
  edit(routine: Routine): void
  remove(routine: Routine): void
  sheets: ReactNode
}

/** The routine sheets shared by the start tab and the catalogue: import, create, view, edit, delete. */
export function useRoutineSheets(
  routines: readonly Routine[],
  exerciseById: ReadonlyMap<string, Exercise>,
  onStart?: (routineId: string) => void,
): RoutineSheets {
  // null: closed; 'new': creating; a routine: editing it
  const [editing, setEditing] = useState<Routine | 'new' | null>(null)
  const [choosingImport, setChoosingImport] = useState(false)
  const [importing, setImporting] = useState<ImportSource | null>(null)
  const [deleting, setDeleting] = useState<Routine | null>(null)
  const [viewingId, setViewingId] = useState<string>()
  const viewing = routines.find((r) => r.id === viewingId)
  const sheets = (
    <>
      {choosingImport && (
        <SheetImport
          onClose={() => setChoosingImport(false)}
          onImport={(source) => {
            setChoosingImport(false)
            setImporting(source)
          }}
        />
      )}
      {importing && <RoutineImport source={importing} onClose={() => setImporting(null)} />}
      {viewing && (
        <RoutineDetails
          routine={viewing}
          exerciseById={new Map(exerciseById)}
          onStart={onStart && (() => onStart(viewing.id))}
          onEdit={() => {
            setViewingId(undefined)
            setEditing(viewing)
          }}
          onDelete={() => {
            setViewingId(undefined)
            setDeleting(viewing)
          }}
          onClose={() => setViewingId(undefined)}
        />
      )}
      {editing && <RoutineEditor routine={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {deleting && <DeleteRoutineSheet routine={deleting} onClose={() => setDeleting(null)} onDeleted={() => setDeleting(null)} />}
    </>
  )
  return {
    openImport: () => setChoosingImport(true),
    openNew: () => setEditing('new'),
    open: (r) => setViewingId(r.id),
    edit: setEditing,
    remove: setDeleting,
    sheets,
  }
}
