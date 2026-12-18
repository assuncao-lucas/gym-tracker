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
  /** The cancel button's label ("Not now"…); default Cancel. */
  cancelLabel?: string
  /** Instead of one action, several to pick from (askChoice), each with the value it answers. */
  choices?: readonly { value: string; label: string }[]
  /** false: cancelled; true: confirmed; a string: the choice picked. */
  resolve(answer: boolean | string): void
}

let queue: readonly DialogRequest[] = []
let nextId = 1
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

function ask(request: Omit<DialogRequest, 'id' | 'resolve'>): Promise<boolean | string> {
  return new Promise((resolve) => {
    const id = nextId++
    queue = [
      ...queue,
      {
        ...request,
        id,
        resolve: (answer) => {
          queue = queue.filter((r) => r.id !== id)
          emit()
          resolve(answer)
        },
      },
    ]
    emit()
  })
}

/** Asks to confirm: true for the action (`confirmLabel`, else OK), false for Cancel (`cancelLabel`). */
export async function askConfirm(message: string, options: { confirmLabel?: string; cancelLabel?: string } = {}): Promise<boolean> {
  return (await ask({ kind: 'confirm', message, ...options })) === true
}

/** Asks to pick one of several actions (the first is the main one): its value, or undefined for Cancel. */
export async function askChoice<T extends string>(message: string, choices: readonly { value: T; label: string }[]): Promise<T | undefined> {
  const answer = await ask({ kind: 'confirm', message, choices })
  return typeof answer === 'string' ? (answer as T) : undefined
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
