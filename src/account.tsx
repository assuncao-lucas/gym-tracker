import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AccountContext,
  accountError,
  type Account,
  type AccountNotice,
  type AccountUser,
  type AdminAccount,
} from './accountContext'
import { supabase } from './data/supabase'
import { TERMS_VERSION } from './i18n/terms'
import { setAccountRequested } from './ui/accountGate'

function toUser(session: Session): AccountUser {
  return { id: session.user.id, email: session.user.email ?? '' }
}

interface Profile {
  status: 'pending' | 'approved' | 'rejected'
  is_admin: boolean
  terms_version: string | null
}

/** What admitting a session decided. */
/** The account last seen to be the owner's, so being offline at start (out on a ride) does not hide what is only theirs. */
const ADMIN_KEY = 'gym-tracker.admin'

type Outcome = 'ok' | 'terms' | AccountNotice | 'none'

/**
 * The account, with the invitation rules of supabase/migrations/20261213120000: a new account
 * waits for the owner's approval (it is signed out with a notice until then), and an approved one
 * on older terms is asked to accept the current ones before it syncs.
 */
export function AccountProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AccountUser | null | undefined>(supabase ? undefined : null)
  const [termsNeeded, setTermsNeeded] = useState<AccountUser | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [notice, setNotice] = useState<AccountNotice | null>(null)
  // the session already admitted, so repeated auth events do not ask the server again
  const admitted = useRef<string | null>(null)

  const admit = useCallback(async (session: Session | null): Promise<Outcome> => {
    if (!supabase) return 'none'
    if (!session) {
      admitted.current = null
      setUser(null)
      setTermsNeeded(null)
      setIsAdmin(false)
      return 'none'
    }
    if (admitted.current === session.user.id) return 'ok'
    const { data, error } = await supabase
      .from('profiles')
      .select('status, is_admin, terms_version')
      .eq('user_id', session.user.id)
      .maybeSingle<Profile>()
    if (error) {
      // Offline at start: keep the saved session; the server still refuses an unapproved account.
      setIsAdmin(localStorage.getItem(ADMIN_KEY) === session.user.id)
      setUser(toUser(session))
      return 'ok'
    }
    if (!data || data.status !== 'approved') {
      const outcome: AccountNotice = data?.status === 'rejected' ? 'rejected' : 'pending'
      await supabase.auth.signOut({ scope: 'local' })
      setNotice(outcome)
      // waiting for approval, the app keeps working on this phone; turned away, it asks again
      setAccountRequested(outcome === 'pending')
      return outcome
    }
    admitted.current = session.user.id
    setIsAdmin(data.is_admin)
    if (data.is_admin) localStorage.setItem(ADMIN_KEY, session.user.id)
    else localStorage.removeItem(ADMIN_KEY)
    if (data.terms_version !== TERMS_VERSION) {
      setTermsNeeded(toUser(session))
      setUser(null)
      return 'terms'
    }
    setTermsNeeded(null)
    setUser(toUser(session))
    return 'ok'
  }, [])

  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      // outside the callback: Supabase calls made inside it can deadlock
      setTimeout(() => void admit(session), 0)
    })
    return () => data.subscription.unsubscribe()
  }, [admit])

  const account = useMemo<Account>(
    () => ({
      available: supabase !== null,
      user,
      async signIn(email, password) {
        if (!supabase) return 'unknown'
        setNotice(null)
        const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (error) return accountError(error)
        const outcome = await admit(data.session)
        return outcome === 'pending' || outcome === 'rejected' ? outcome : null
      },
      async signUp(email, password) {
        if (!supabase) return 'unknown'
        setNotice(null)
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { terms_version: TERMS_VERSION } },
        })
        if (error) return accountError(error)
        if (!data.session) {
          setAccountRequested(true)
          return 'confirm'
        }
        const outcome = await admit(data.session)
        return outcome === 'pending' || outcome === 'rejected' ? outcome : null
      },
      async signOut() {
        // 'local': this device only; a network failure must not keep the user signed in
        await supabase?.auth.signOut({ scope: 'local' })
      },
      async changePassword(current, next) {
        if (!supabase || !user) return 'unknown'
        // signing in again checks the current password (and makes this session a fresh one)
        const check = await supabase.auth.signInWithPassword({ email: user.email, password: current })
        if (check.error) return check.error.code === 'invalid_credentials' ? 'wrongPassword' : accountError(check.error)
        const { error } = await supabase.auth.updateUser({ password: next })
        if (error) return accountError(error)
        // whoever may know the old password is out; failing this, the password is still changed
        await supabase.auth.signOut({ scope: 'others' })
        return null
      },
      async deleteAccount() {
        if (!supabase) return false
        const { error } = await supabase.rpc('delete_my_account')
        if (error) return false
        await supabase.auth.signOut({ scope: 'local' })
        return true
      },
      notice,
      clearNotice: () => setNotice(null),
      termsNeeded,
      async acceptTerms() {
        if (!supabase || !termsNeeded) return false
        const { error } = await supabase.rpc('accept_terms', { version: TERMS_VERSION })
        if (error) return false
        setUser(termsNeeded)
        setTermsNeeded(null)
        return true
      },
      isAdmin,
      async listAccounts() {
        if (!supabase) return null
        const { data, error } = await supabase.rpc('admin_accounts')
        if (error || !Array.isArray(data)) return null
        return (data as Record<string, unknown>[]).map(
          (r): AdminAccount => ({
            userId: String(r.user_id),
            email: String(r.email ?? ''),
            status: r.status as AdminAccount['status'],
            createdAt: Date.parse(String(r.created_at)),
            workouts7d: Number(r.workouts_7d ?? 0),
            workouts30d: Number(r.workouts_30d ?? 0),
            workoutsTotal: Number(r.workouts_total ?? 0),
            lastWorkout: r.last_workout == null ? null : Number(r.last_workout),
          }),
        )
      },
      async review(userId, approve) {
        if (!supabase) return false
        const { error } = await supabase.rpc('review_signup', { target: userId, approve })
        return !error
      },
    }),
    [user, notice, termsNeeded, isAdmin, admit],
  )

  return <AccountContext.Provider value={account}>{children}</AccountContext.Provider>
}
