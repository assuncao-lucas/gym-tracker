import type { MessageKey } from '../i18n/en'
import type { TabId } from '../nav'

/** One step of a tour: what the cat says, beside the element it is about. */
export interface TourStep {
  /** The `data-tour` name of the element to highlight; none (or not on screen) centres the bubble. */
  target?: string
  /** The tab to go to first, where the element is. */
  tab?: TabId
  text: MessageKey
}

/** The first tour: the app's tabs, one by one. */
export const TOUR_STEPS: readonly TourStep[] = [
  { text: 'tour.welcome' },
  { target: 'next', text: 'tour.start' },
  { target: 'tab-workout', text: 'tour.workout' },
  { target: 'tab-cardio', text: 'tour.cardio' },
  { target: 'tab-history', text: 'tour.history' },
  { target: 'tab-exercises', text: 'tour.exercises' },
  { target: 'tab-settings', text: 'tour.settings' },
  { target: 'next', text: 'tour.end' },
]

/** Without an account, the tour ends by asking for one (in Settings) so the history is kept safe. */
export const TOUR_STEPS_NO_ACCOUNT: readonly TourStep[] = [
  ...TOUR_STEPS.slice(0, -1),
  { target: 'next', text: 'tour.startHere' },
  { target: 'tab-settings', text: 'tour.account' },
]

/**
 * What's new, release by release: a short tour the cat gives once to someone already using the app
 * (someone new gets the first tour instead, and none of these). Each release with a new feature
 * adds its entry here, newest last.
 */
export const NEWS: readonly { id: string; steps: readonly TourStep[] }[] = [
  {
    id: '0.58.0',
    steps: [
      { text: 'news.0580.intro' },
      { tab: 'workout', target: 'program-new', text: 'news.0580.plans' },
      { tab: 'workout', target: 'import', text: 'news.0580.import' },
      { tab: 'workout', target: 'past-workout', text: 'news.0580.past' },
      { tab: 'home', text: 'news.0580.more' },
    ],
  },
  {
    id: '0.59.0',
    steps: [
      { tab: 'home', target: 'week-line', text: 'news.0590.period' },
      { tab: 'workout', text: 'news.0590.plan' },
      { tab: 'home', target: 'week-line', text: 'news.0590.compare' },
    ],
  },
]

const SEEN_KEY = 'gym-tracker.newsSeen'

function seen(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

/** The steps of every release not shown yet on this device, oldest first. */
export function unseenNews(): TourStep[] {
  const done = new Set(seen())
  return NEWS.filter((n) => !done.has(n.id)).flatMap((n) => n.steps)
}

/** Every release's news counts as shown (after it was, or for someone new, who needs none). */
export function markNewsSeen() {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(NEWS.map((n) => n.id)))
  } catch {
    // not kept: shown again next time
  }
}
