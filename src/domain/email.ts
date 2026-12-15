/**
 * An e-mail shown partly, enough for its owner to recognise it ("lu•••@gmail.com"): another
 * account signing in on the phone is told whose data is there without seeing the whole address.
 */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@')
  if (at <= 0) return '•••'
  const name = email.slice(0, at)
  return `${name.slice(0, Math.min(2, name.length - 1) || 1)}•••${email.slice(at)}`
}
