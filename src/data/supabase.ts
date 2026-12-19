import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_KEY

/** Where the sign-in is kept (localStorage). */
export const SESSION_KEY = 'gym-tracker.auth'

/**
 * The Supabase client, or null when the build has no project configured (the app then works
 * exactly as before, on the phone only). The session is kept in localStorage, so signing in
 * happens once per device.
 */
export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          // sign-in is by password, typed in the app: nothing ever arrives in the URL
          detectSessionInUrl: false,
          storageKey: SESSION_KEY,
        },
      })
    : null
