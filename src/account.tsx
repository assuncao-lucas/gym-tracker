import type { Session } from '@supabase/supabase-js'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { AccountContext, accountError, type Account, type AccountUser } from './accountContext'
import { supabase } from './data/supabase'

function toUser(session: Session | null): AccountUser | null {
  return session ? { id: session.user.id, email: session.user.email ?? '' } : null
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AccountUser | null | undefined>(supabase ? undefined : null)

  useEffect(() => {
    if (!supabase) return
    void supabase.auth.getSession().then(({ data }) => setUser(toUser(data.session)))
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUser(toUser(session)))
    return () => data.subscription.unsubscribe()
  }, [])

  const account = useMemo<Account>(
    () => ({
      available: supabase !== null,
      user,
      async signIn(email, password) {
        if (!supabase) return 'unknown'
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        return error ? accountError(error) : null
      },
      async signUp(email, password) {
        if (!supabase) return 'unknown'
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password })
        if (error) return accountError(error)
        return data.session ? null : 'confirm'
      },
      async signOut() {
        // 'local': this device only; a network failure must not keep the user signed in
        await supabase?.auth.signOut({ scope: 'local' })
      },
    }),
    [user],
  )

  return <AccountContext.Provider value={account}>{children}</AccountContext.Provider>
}
