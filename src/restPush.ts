import { supabase } from './data/supabase'
import { detectDevice, isInstalled } from './install'
import { logError } from './errorLog'

/**
 * The rest alarm in other apps (M7). While the app is on screen the bell rings; when the phone
 * has frozen it (another app, a locked screen) only a push sent by the server can reach it. So
 * each rest also writes its end time to this phone's row in `push_devices`, and a server job sends
 * the push at that time (supabase/migrations/20261218120000_rest_alarms.sql). Turned on per phone
 * in Settings → Rest; it needs a signed-in account. Every failure is silent: no network only
 * means no push, and the bell still rings on screen.
 */

const ON_KEY = 'gym-tracker.restPush'
const DEVICE_KEY = 'gym-tracker.deviceId'
/** The day (YYYY-MM-DD) the app last asked for the alarm on this phone. */
const ASKED_KEY = 'gym-tracker.restPushAsked'
/** Turned off by the person in Settings: then it is never asked for again. */
const OFF_KEY = 'gym-tracker.restPushOff'
const FUNCTION = 'send-rest-alarms'
/** The weekly reminder's text last written for this phone (JSON; null: none wanted). */
const REMIND_KEY = 'gym-tracker.remindText'
/** Turned off by the person in Settings. */
const REMIND_OFF_KEY = 'gym-tracker.remindOff'

/**
 * Notes in the error log (Settings) what the alarm did and why, while it is being checked on real
 * phones: whether the app asked, what was answered, and where turning it on failed.
 */
export function notePush(text: string): void {
  logError('push', Object.assign(new Error(text), { stack: '' }))
}

/** The alarm's state on this phone, for the notes. */
export function pushState(): string {
  const permission = 'Notification' in window ? Notification.permission : 'none'
  return `on:${restPushOn()} off:${restPushOffByUser()} asked:${localStorage.getItem(ASKED_KEY) ?? '-'} availability:${currentAvailability()} permission:${permission}`
}

/**
 * How long before the end of a rest the app, if it is on screen, calls the push off: the bell
 * rings there, and the push would come on top of it. The request must reach the server before
 * the job takes the alarm (at the end time, checked every second), so on a slow network (3G at
 * the gym) it leaves earlier, by how long the last write took. Not always that early: leaving the
 * app after calling it off has to set it again.
 */
export const LEAD_MIN_MS = 3500
export const LEAD_MAX_MS = 15_000

export function leadFor(writeMs: number): number {
  return Math.min(LEAD_MAX_MS, Math.max(LEAD_MIN_MS, 2000 + 2 * writeMs))
}

export type RestPushAvailability = 'ok' | 'install' | 'unsupported' | 'blocked'

/** Whether this phone can get the pushes: an iPhone only from the home-screen app, and with notifications allowed. */
export function restPushAvailability(env: {
  hasPush: boolean
  installed: boolean
  ios: boolean
  permission: NotificationPermission | 'none'
}): RestPushAvailability {
  if (env.ios && !env.installed) return 'install'
  if (!env.hasPush || env.permission === 'none') return 'unsupported'
  if (env.permission === 'denied') return 'blocked'
  return 'ok'
}

export function currentAvailability(): RestPushAvailability {
  return restPushAvailability({
    hasPush: 'serviceWorker' in navigator && 'PushManager' in window,
    installed: isInstalled(),
    ios: detectDevice().platform === 'ios',
    permission: 'Notification' in window ? Notification.permission : 'none',
  })
}

/** When, from now, the app on screen should call the push off (0 = at once). */
export function screenCancelDelay(endAt: number, now: number, leadMs: number): number {
  return Math.max(0, endAt - leadMs - now)
}

export const restPushOn = () => localStorage.getItem(ON_KEY) === 'on'
export const restPushOffByUser = () => localStorage.getItem(OFF_KEY) === 'yes'

/**
 * What to do for a signed-in account whose alarm is not working on this phone. It is on by
 * default: the app asks, once a day until it is on (iOS shows its permission prompt only after a
 * tap), never turning it on by itself (notifications allowed but the alarm off means it was turned
 * off, possibly before Settings remembered that), and when the phone
 * blocks Pump's notifications it says where to allow them, as often. Never when the person turned
 * it off in Settings, nor while it cannot work here (e.g. an iPhone outside the home-screen app).
 */
export function restPushOffer(env: {
  askedToday: boolean
  offByUser: boolean
  on: boolean
  availability: RestPushAvailability
  permission: NotificationPermission | 'none'
}): 'none' | 'ask' | 'unblock' {
  if (env.offByUser || env.availability === 'install' || env.availability === 'unsupported') return 'none'
  if (env.on && env.availability === 'ok' && env.permission === 'granted') return 'none'
  if (env.askedToday) return 'none'
  return env.availability === 'blocked' ? 'unblock' : 'ask'
}

const today = () => new Date().toLocaleDateString('sv') // YYYY-MM-DD, the phone's day

export function currentOffer() {
  return restPushOffer({
    askedToday: localStorage.getItem(ASKED_KEY) === today(),
    offByUser: restPushOffByUser(),
    on: restPushOn(),
    availability: currentAvailability(),
    permission: 'Notification' in window ? Notification.permission : 'none',
  })
}

export const markRestPushAsked = () => localStorage.setItem(ASKED_KEY, today())

/** One of the push's phrases (one per line in the translation), picked at random. */
export function pickPhrase(lines: string, random = Math.random()): string {
  const list = lines.split('\n').filter(Boolean)
  return list[Math.min(list.length - 1, Math.floor(random * list.length))] ?? ''
}

function deviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY)
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem(DEVICE_KEY, id)
  }
  return id
}

async function userId(): Promise<string | null> {
  return (await supabase?.auth.getSession())?.data.session?.user.id ?? null
}

/** Subscribes this phone to push (asking permission when needed) and saves the subscription. */
async function saveSubscription(ask: boolean): Promise<'on' | 'denied' | 'error'> {
  if (!supabase) return 'error'
  if (ask && Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') return 'denied'
  const user = await userId()
  if (!user) {
    notePush('subscription: no session')
    return 'error'
  }
  const registration = await navigator.serviceWorker.ready
  let subscription = await registration.pushManager.getSubscription()
  if (!subscription) {
    // a plain GET (no headers, so no CORS preflight): the function answers it with the public key
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${FUNCTION}`)
    const { publicKey } = (await res.json()) as { publicKey?: string }
    if (!publicKey) {
      notePush('subscription: no public key')
      return 'error'
    }
    const key = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
    subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  }
  const { endpoint, keys } = subscription.toJSON()
  const remind = storedReminder()
  const { error } = await supabase.from('push_devices').upsert({
    user_id: user,
    device_id: deviceId(),
    endpoint,
    p256dh: keys?.p256dh,
    auth: keys?.auth,
    remind_title: remind?.title ?? null,
    remind_body: remind?.body ?? null,
    updated_at: new Date().toISOString(),
  })
  if (error) notePush(`subscription: not saved (${error.code ?? error.message})`)
  return error ? 'error' : 'on'
}

/** Turns the pushes on for this phone. Call it from a tap: iOS asks for permission only then. */
export async function enableRestPush(): Promise<'on' | 'denied' | 'error'> {
  try {
    const result = await saveSubscription(true)
    if (result === 'on') {
      localStorage.setItem(ON_KEY, 'on')
      localStorage.removeItem(OFF_KEY)
    }
    notePush(`turned on: ${result}`)
    return result
  } catch (e) {
    notePush(`turned on: failed (${e instanceof Error ? `${e.name} ${e.message}` : String(e)})`)
    return 'error'
  }
}

/** Turns the pushes off for this phone; `byUser`: from Settings, so the app stops asking for them. */
export async function disableRestPush(byUser = false): Promise<void> {
  notePush(`turned off${byUser ? ' in Settings' : ''}`)
  localStorage.removeItem(ON_KEY)
  if (byUser) localStorage.setItem(OFF_KEY, 'yes')
  try {
    await supabase?.from('push_devices').delete().eq('device_id', deviceId())
    await (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe()
  } catch {
    // offline: the row stays, but nothing schedules alarms on it any more
  }
}

/** Saves the subscription again, once the account is known: browsers renew it now and then. */
export async function refreshRestPush(): Promise<void> {
  if (!restPushOn() || currentAvailability() !== 'ok') return
  await saveSubscription(false).catch(() => {})
}

// ---- the weekly reminder to train ----------------------------------------------------------
// With the alarm on, the server also sends a push once a week has gone by since the last workout
// or ride, and once a week more while nothing is done (20270101120000_weekly_reminder.sql). The
// phone gives it its text, in its language; none when turned off in Settings.

type ReminderText = { title: string; body: string }

export const weeklyReminderOn = () => localStorage.getItem(REMIND_OFF_KEY) !== 'yes'

function storedReminder(): ReminderText | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(REMIND_KEY) ?? 'null')
    return value && typeof value === 'object' && 'title' in value && 'body' in value ? (value as ReminderText) : null
  } catch {
    return null
  }
}

/**
 * Keeps this phone's reminder text (or none, when turned off), and writes it to its row when it
 * changed and the alarm is on. A write lost offline is made again with the subscription, as the
 * app opens (refreshRestPush).
 */
export async function saveWeeklyReminder(text: ReminderText): Promise<void> {
  const value = weeklyReminderOn() ? text : null
  const json = JSON.stringify(value)
  if (localStorage.getItem(REMIND_KEY) === json) return
  localStorage.setItem(REMIND_KEY, json)
  if (!restPushOn() || !supabase) return
  try {
    await supabase
      .from('push_devices')
      .update({ remind_title: value?.title ?? null, remind_body: value?.body ?? null, updated_at: new Date().toISOString() })
      .eq('device_id', deviceId())
  } catch {
    // offline: see above
  }
}

/** Settings: the reminder on or off on this phone. */
export async function setWeeklyReminder(on: boolean, text: ReminderText): Promise<void> {
  if (on) localStorage.removeItem(REMIND_OFF_KEY)
  else localStorage.setItem(REMIND_OFF_KEY, 'yes')
  await saveWeeklyReminder(text)
}

/** Takes the rest notices off the notification list: back in the app, they have nothing left to say. */
export async function clearRestNotices(): Promise<void> {
  try {
    const registration = await navigator.serviceWorker?.getRegistration()
    for (const n of (await registration?.getNotifications()) ?? []) n.close()
  } catch {
    // not supported here: they stay until dismissed by hand
  }
}

// One write at a time, and only the latest one waiting: quick taps on ±15 s must not land out of
// order, nor one stuck on a bad network hold the next ones back.
interface AlarmWrite {
  fireAt: number | null
  text?: { title: string; body: string }
}
let waiting: AlarmWrite | undefined
let sendingSince: number | undefined
let lastWriteMs = 0
const TRIES = 4
const WRITE_TIMEOUT_MS = 6000

/** How early to call the push off now (see leadFor): by the last write, or the one still on its way. */
export function currentLeadMs(): number {
  return leadFor(Math.max(lastWriteMs, sendingSince === undefined ? 0 : Date.now() - sendingSince))
}

async function writeAlarm({ fireAt, text }: AlarmWrite): Promise<boolean> {
  try {
    const { error } = await supabase!
      .from('push_devices')
      .update({
        fire_at: fireAt === null ? null : new Date(fireAt).toISOString(),
        title: fireAt === null ? null : text?.title,
        body: fireAt === null ? null : text?.body,
        updated_at: new Date().toISOString(),
      })
      .eq('device_id', deviceId())
      .abortSignal(AbortSignal.timeout(WRITE_TIMEOUT_MS))
    return !error
  } catch {
    return false
  }
}

async function sendAlarms(): Promise<void> {
  if (sendingSince !== undefined) return
  while (waiting) {
    const next = waiting
    waiting = undefined
    // tried again while nothing newer waits: a lost one would let the push through (or lose it)
    for (let i = 0; i < TRIES && !waiting; i++) {
      if (next.fireAt !== null && next.fireAt < Date.now()) break
      sendingSince = Date.now()
      const ok = await writeAlarm(next)
      lastWriteMs = Date.now() - sendingSince
      if (ok) break
      await new Promise((resolve) => setTimeout(resolve, 400))
    }
  }
  sendingSince = undefined
}

/** Sets this phone's alarm (or clears it, with null). Does nothing unless the pushes are on. */
export function setRestAlarm(fireAt: number | null, text?: { title: string; body: string }): void {
  if (!supabase || !restPushOn()) return
  waiting = { fireAt, text }
  void sendAlarms()
}
