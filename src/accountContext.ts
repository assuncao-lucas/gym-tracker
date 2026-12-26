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
  | 'wrongPassword'
  | 'samePassword'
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
    case 'same_password':
      return 'samePassword'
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

/** Why an account cannot be used yet: waiting for the owner's approval, or not approved. */
export type AccountNotice = 'pending' | 'rejected'

/** An account as the admin sees it in Settings, with how many workouts it finished. */
export interface AdminAccount {
  userId: string
  email: string
  status: 'pending' | 'approved' | 'rejected'
  createdAt: number
  /** Finished workouts in the last 7 and 30 days, and in all. */
  workouts7d: number
  workouts30d: number
  workoutsTotal: number
  lastWorkout: number | null
}

export interface Account {
  /** False when the build has no Supabase project: the account UI is hidden. */
  available: boolean
  /**
   * The signed-in account, once it is approved and has accepted the current terms (sync runs
   * only then). Undefined while the saved session is being read.
   */
  user: AccountUser | null | undefined
  signIn(email: string, password: string): Promise<AccountError | AccountNotice | null>
  /**
   * Creates an account that has accepted the current terms. It then waits for approval
   * ('pending'); 'confirm' when the project requires e-mail confirmation first.
   */
  signUp(email: string, password: string): Promise<AccountError | AccountNotice | 'confirm' | null>
  signOut(): Promise<void>
  /**
   * Changes the password, once the current one is checked; the account's other devices are then
   * signed out (they ask for the new one).
   */
  changePassword(current: string, next: string): Promise<AccountError | null>
  /** Deletes the account and everything it stored in the cloud (not this phone's data), then signs out. */
  deleteAccount(): Promise<boolean>
  /** Set when an account was turned away (at sign-in, or a saved one at start): shown in Settings. */
  notice: AccountNotice | null
  clearNotice(): void
  /** Signed in and approved, but the current terms are not accepted yet: the app asks for them. */
  termsNeeded: AccountUser | null
  acceptTerms(): Promise<boolean>
  /** The owner: approves sign-ups and sees how many workouts each account finished. */
  isAdmin: boolean
  listAccounts(): Promise<AdminAccount[] | null>
  review(userId: string, approve: boolean): Promise<boolean>
}

export const AccountContext = createContext<Account | null>(null)

export function useAccount(): Account {
  const account = useContext(AccountContext)
  if (!account) throw new Error('useAccount must be used inside <AccountProvider>')
  return account
}

let formRequested: 'signUp' | 'signIn' | null = null

/**
 * A "Create an account" (or "Sign in") button outside Settings: Settings then opens on that form,
 * scrolled into view.
 */
export function requestSignUp(mode: 'signUp' | 'signIn' = 'signUp'): void {
  formRequested = mode
}

/** Reads the request once (Settings → Account), so a later visit opens as usual. */
export function takeSignUpRequest(): 'signUp' | 'signIn' | null {
  const requested = formRequested
  formRequested = null
  return requested
}
