import { useState, type ReactNode } from 'react'
import type { Program } from '../domain/programs'
import type { Routine } from '../domain/types'
import { ArchivedPrograms, ProgramDetails, ProgramEditor, ProgramSummarySheet } from './ProgramViews'
import { usePrograms } from './programs'

/** What opens the plan sheets, and the sheets themselves (render `sheets` once). */
export interface ProgramSheets {
  programs: Program[]
  /** A new plan, with these routines to start with when given. */
  openNew(routineIds?: string[]): void
  open(program: Program): void
  openSummary(program: Program): void
  openArchived(): void
  sheets: ReactNode
}

/** The plan sheets: create, view, edit, its summary, and the archived ones. */
export function useProgramSheets(routines: readonly Routine[]): ProgramSheets {
  const programs = usePrograms()
  const [editing, setEditing] = useState<{ program?: Program; routineIds?: string[] } | null>(null)
  const [viewingId, setViewingId] = useState<string>()
  const [summaryOf, setSummaryOf] = useState<Program>()
  const [archived, setArchived] = useState(false)
  const viewing = programs.find((p) => p.id === viewingId)
  const sheets = (
    <>
      {archived && (
        <ArchivedPrograms
          programs={programs}
          onOpen={(p) => {
            setArchived(false)
            setViewingId(p.id)
          }}
          onClose={() => setArchived(false)}
        />
      )}
      {viewing && (
        <ProgramDetails
          program={viewing}
          routines={routines}
          onSummary={() => {
            setViewingId(undefined)
            setSummaryOf(viewing)
          }}
          onEdit={() => {
            setViewingId(undefined)
            setEditing({ program: viewing })
          }}
          onClose={() => setViewingId(undefined)}
        />
      )}
      {editing && <ProgramEditor program={editing.program} routineIds={editing.routineIds} routines={routines} programs={programs} onClose={() => setEditing(null)} />}
      {summaryOf && <ProgramSummarySheet program={summaryOf} onClose={() => setSummaryOf(undefined)} />}
    </>
  )
  return {
    programs,
    openNew: (routineIds) => setEditing({ routineIds }),
    open: (p) => setViewingId(p.id),
    openSummary: setSummaryOf,
    openArchived: () => setArchived(true),
    sheets,
  }
}
