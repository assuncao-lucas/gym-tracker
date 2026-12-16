import { useCallback, useEffect, useState } from 'react'

/** A short message that disappears by itself (after `ms`, 2.5 s unless said). */
export function useToast(): [string | undefined, (message: string, ms?: number) => void] {
  const [toast, setToast] = useState<{ message: string; ms: number }>()
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(undefined), toast.ms)
    return () => clearTimeout(timer)
  }, [toast])
  const show = useCallback((message: string, ms = 2500) => setToast({ message, ms }), [])
  return [toast?.message, show]
}
