import type { ReactNode } from 'react'
import type { TabId } from '../nav'
import { DUMBBELL } from './dumbbell'

/** Line icons for the tab bar, drawn in the current text colour so they follow the theme. */
const PATHS: Record<TabId, ReactNode> = {
  // a house
  home: <path d="M3.5 11 12 4l8.5 7M6 9.2V20h4.5v-5.5h3V20H18V9.2" />,
  workout: DUMBBELL,
  // a heartbeat
  cardio: <path d="M2.5 12.5h4l2.5-6.5 4.5 12.5 2.8-6h5.2" />,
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

/** A rubbish bin, for delete buttons. */
export function TrashIcon() {
  return (
    <svg className="button-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h16M10 3.5h4M6.5 7l1 12.5a1.5 1.5 0 0 0 1.5 1.4h6a1.5 1.5 0 0 0 1.5-1.4l1-12.5M10 11v6M14 11v6" />
    </svg>
  )
}

/** A cross, to close a sheet (bigger than a text ✕, and drawn the same on every phone). */
export function CloseIcon() {
  return (
    <svg className="close-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

/** A label beside a trash can: every button that deletes, discards, clears or removes shows one. */
export function TrashLabel({ children }: { children: ReactNode }) {
  return (
    <span className="with-icon">
      <TrashIcon />
      {children}
    </span>
  )
}

/** Two arrows going opposite ways, for swapping an exercise for another. */
export function SwapIcon() {
  return (
    <svg className="button-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4" />
    </svg>
  )
}

/** Two chain links, for joining exercises in a superset. */
export function LinkIcon() {
  return (
    <svg className="button-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
    </svg>
  )
}

/** A label beside the swap arrows: every button that swaps an exercise shows one. */
export function SwapLabel({ children }: { children: ReactNode }) {
  return (
    <span className="with-icon">
      <SwapIcon />
      {children}
    </span>
  )
}

/** Two paths joining into one, for merging an exercise with another. */
export function MergeIcon() {
  return (
    <svg className="button-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 5h3.5l5 7h7.5M4 19h3.5l5-7M17 9l3 3-3 3" />
    </svg>
  )
}

/** Two sheets, one over the other, for copying. */
export function CopyIcon() {
  return (
    <svg className="button-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h8" />
    </svg>
  )
}

/** A pencil, for edit buttons. */
export function PencilIcon() {
  return (
    <svg className="button-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16v4zM13.5 6.5l4 4" />
    </svg>
  )
}

/** A chevron for anything that folds: pointing down when closed (opens it), up when open (folds it). */
export function ChevronIcon({ open, className = 'chevron' }: { open: boolean; className?: string }) {
  return (
    <svg className={open ? `${className} open` : className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 9.5l6 6 6-6" />
    </svg>
  )
}

/**
 * The account: a cat's head, as a line icon in the theme's colour. Filled once signed in, so the
 * start screen shows at a glance whether the workouts are kept in the cloud.
 */
export function AccountIcon({ signedIn }: { signedIn: boolean }) {
  return (
    <svg className="account-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.6 11.2 5 3.6l4.6 3.6a8.6 8.6 0 0 1 4.8 0L19 3.6l.4 7.6c.5 5.2-3 8.8-7.4 8.8s-7.9-3.6-7.4-8.8Z" fill={signedIn ? 'currentColor' : 'none'} />
      <circle cx="9.2" cy="12.6" r=".6" fill={signedIn ? 'var(--surface)' : 'currentColor'} stroke={signedIn ? 'var(--surface)' : 'currentColor'} />
      <circle cx="14.8" cy="12.6" r=".6" fill={signedIn ? 'var(--surface)' : 'currentColor'} stroke={signedIn ? 'var(--surface)' : 'currentColor'} />
    </svg>
  )
}
