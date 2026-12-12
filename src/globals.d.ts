/// <reference types="vite-plugin-pwa/vanillajs" />

/** The package.json version, injected by Vite at build time. */
declare const __APP_VERSION__: string

interface ImportMetaEnv {
  /** Supabase project URL and publishable key (public; see supabase/README.md). Unset: no account features. */
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_KEY?: string
}
