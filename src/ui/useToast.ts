import { useEffect, useState } from 'react'

/** A short message that disappears by itself. */
export function useToast(): [string | undefined, (message: string) => void] {
  const [toast, setToast] = useState<string>()
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(undefined), 2500)
    return () => clearTimeout(timer)
  }, [toast])
  return [toast, setToast]
}
