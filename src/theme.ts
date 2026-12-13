/** Colour theme and light/dark appearance, applied as data attributes on <html> (see index.css). */
export const THEMES = ['orange', 'green', 'blue', 'purple', 'pink'] as const
export type Theme = (typeof THEMES)[number]
export const APPEARANCES = ['auto', 'light', 'blue', 'gray', 'dark'] as const
export type Appearance = (typeof APPEARANCES)[number]

export const THEME_KEY = 'gym-tracker.theme'
export const APPEARANCE_KEY = 'gym-tracker.appearance'

/** The page background in each mode, for the browser's status bar colour. */
const BACKGROUND = { light: '#f4f4f6', blue: '#cfe6ff', gray: '#2a2a2f', dark: '#000000' }

export function loadTheme(): Theme {
  const saved = localStorage.getItem(THEME_KEY)
  return (THEMES as readonly string[]).includes(saved ?? '') ? (saved as Theme) : 'orange'
}

export function loadAppearance(): Appearance {
  const saved = localStorage.getItem(APPEARANCE_KEY)
  return (APPEARANCES as readonly string[]).includes(saved ?? '') ? (saved as Appearance) : 'auto'
}

export function applyTheme(theme: Theme, appearance: Appearance): void {
  const root = document.documentElement
  root.dataset.theme = theme
  root.dataset.appearance = appearance
  // index.html has one theme-color per system mode; a forced appearance overrides both.
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const systemMode = meta.media.includes('dark') ? 'dark' : 'light'
    // Auto is blue when the system is light, dark when it is dark.
    meta.content = BACKGROUND[appearance === 'auto' ? (systemMode === 'light' ? 'blue' : 'dark') : appearance]
  }
}
