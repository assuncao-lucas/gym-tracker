import type { AuthError } from '@supabase/supabase-js'
import { createContext, useContext } from 'react'

export interface AccountUser {
  id: string
  email: string
}

/** Why a sign-in or sign-up failed, as a translation key suffix (`account.error.*`). */
export type AccountError =
  | 'invalidCredentials'
  | 'emailTaken'
  | 'weakPassword'
  | 'invalidEmail'
  | 'notConfirmed'
  | 'rateLimited'
  | 'network'
  | 'unknown'

/** Maps Supabase Auth errors (by their stable `code`) to the messages the app shows. */
export function accountError(error: Pick<AuthError, 'code' | 'name' | 'status'>): AccountError {
  switch (error.code) {
    case 'invalid_credentials':
      return 'invalidCredentials'
    case 'user_already_exists':
    case 'email_exists':
      return 'emailTaken'
    case 'weak_password':
      return 'weakPassword'
    case 'email_address_invalid':
    case 'validation_failed':
      return 'invalidEmail'
    case 'email_not_confirmed':
      return 'notConfirmed'
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return 'rateLimited'
  }
  if (error.name === 'AuthRetryableFetchError' || error.status === 0) return 'network'
  return 'unknown'
}

export interface Account {
  /** False when the build has no Supabase project: the account UI is hidden. */
  available: boolean
  /** Undefined while the saved session is being read. */
  user: AccountUser | null | undefined
  signIn(email: string, password: string): Promise<AccountError | null>
  /** 'confirm' when the project requires e-mail confirmation before the first sign-in. */
  signUp(email: string, password: string): Promise<AccountError | 'confirm' | null>
  signOut(): Promise<void>
}

export const AccountContext = createContext<Account | null>(null)

export function useAccount(): Account {
  const account = useContext(AccountContext)
  if (!account) throw new Error('useAccount must be used inside <AccountProvider>')
  return account
}
