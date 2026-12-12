/**
 * The rules a new account's password must meet. Six characters is the least Supabase accepts;
 * the character classes make even a short password hard to guess.
 */
export const PASSWORD_MIN_LENGTH = 6

export const PASSWORD_RULES = ['length', 'lower', 'upper', 'digit', 'special'] as const
export type PasswordRule = (typeof PASSWORD_RULES)[number]

const TESTS: Record<PasswordRule, (password: string) => boolean> = {
  length: (p) => [...p].length >= PASSWORD_MIN_LENGTH,
  lower: (p) => /\p{Ll}/u.test(p),
  upper: (p) => /\p{Lu}/u.test(p),
  digit: (p) => /\p{Nd}/u.test(p),
  // anything that is not a letter, a digit or a space: ! @ # ? - _ . and the like
  special: (p) => /[^\p{L}\p{Nd}\s]/u.test(p),
}

/** The rules a password does not meet yet, in the order they are listed. */
export function missingPasswordRules(password: string): PasswordRule[] {
  return PASSWORD_RULES.filter((rule) => !TESTS[rule](password))
}
