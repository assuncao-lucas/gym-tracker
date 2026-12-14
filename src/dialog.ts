import { useSyncExternalStore } from 'react'

/**
 * In-app confirmations and alerts, in the app's theme (the browser's confirm() and alert() can't be
 * styled). Ask from anywhere with askConfirm / showAlert; DialogHost shows them, one at a time.
 */
export interface DialogRequest {
  id: number
  kind: 'confirm' | 'alert'
  message: string
  /** The confirm button's label, naming the action ("Delete", "Discard"…); default OK. */
  confirmLabel?: string
  resolve(ok: boolean): void
}

let queue: readonly DialogRequest[] = []
let nextId = 1
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

function ask(request: Omit<DialogRequest, 'id' | 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    const id = nextId++
    queue = [
      ...queue,
      {
        ...request,
        id,
        resolve: (ok) => {
          queue = queue.filter((r) => r.id !== id)
          emit()
          resolve(ok)
        },
      },
    ]
    emit()
  })
}

/** Asks to confirm: true for the action (`confirmLabel`, else OK), false for Cancel. */
export function askConfirm(message: string, options: { confirmLabel?: string } = {}): Promise<boolean> {
  return ask({ kind: 'confirm', message, ...options })
}

/** Tells something, with a single OK. */
export async function showAlert(message: string): Promise<void> {
  await ask({ kind: 'alert', message })
}

/** The dialog showing now, if any. */
export function useCurrentDialog(): DialogRequest | undefined {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => queue[0],
  )
}
