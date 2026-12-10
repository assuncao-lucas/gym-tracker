import type { TabId } from '../nav'

/** Line icons for the tab bar, drawn in the current text colour so they follow the theme. */
const PATHS: Record<TabId, React.ReactNode> = {
  // a dumbbell
  workout: (
    <>
      <rect x="5" y="6" width="3.2" height="12" rx="1.2" />
      <rect x="15.8" y="6" width="3.2" height="12" rx="1.2" />
      <path d="M2.5 10v4M21.5 10v4M8.2 12h7.6" />
    </>
  ),
  // a calendar
  history: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 9.5h17M8 3v4M16 3v4M8 13.5h.01M12 13.5h.01M16 13.5h.01M8 17h.01M12 17h.01" />
    </>
  ),
  // a list with weight plates as bullets
  exercises: (
    <>
      <circle cx="5.5" cy="6.5" r="2" />
      <circle cx="5.5" cy="12" r="2" />
      <circle cx="5.5" cy="17.5" r="2" />
      <path d="M10.5 6.5h10M10.5 12h10M10.5 17.5h10" />
    </>
  ),
  // sliders
  settings: (
    <>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2.2" />
      <circle cx="9" cy="17" r="2.2" />
    </>
  ),
}

export function TabIcon({ tab }: { tab: TabId }) {
  return (
    <svg className="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[tab]}
    </svg>
  )
}

/** A small dumbbell to sit before a line of text, in the accent colour. */
export function DumbbellIcon() {
  return (
    <svg className="inline-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS.workout}
    </svg>
  )
}
