// Sends the rest-over pushes (M7). See supabase/migrations/20261218120000_rest_alarms.sql.
//
// GET  → { publicKey }: the VAPID public key, which the app subscribes with.
// POST → called every second by the pg_cron job, only when alarms are due, with the alarms it has
//        just taken: { alarms: [{ endpoint, p256dh, auth, title, body, fire_at, kind? }] }. Each one
//        is sent as a Web Push. kind 'remind': the weekly reminder to train (once a day, see
//        20270101120000_weekly_reminder.sql), which may wait hours for a phone that is off. The answer lists each push service's reply (pg_net keeps it for a
//        few hours in net._http_response).
//
// Secrets (Edge Functions → Secrets), set by the owner, none in the repository:
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY  from `npx web-push generate-vapid-keys`
//   REST_ALARM_SECRET                    the same text as the Vault secret 'rest_alarm_secret'
//
// Deploy it with "Verify JWT" off: the shared secret is what lets the cron job in.

import webpush from 'npm:web-push@3.6.7'

interface Alarm {
  endpoint: string
  p256dh: string
  auth: string
  title: string | null
  body: string | null
  fire_at: string
  kind?: 'rest' | 'remind'
}

const publicKey = Deno.env.get('VAPID_PUBLIC_KEY') ?? ''
const privateKey = Deno.env.get('VAPID_PRIVATE_KEY') ?? ''
// Apple and Google accept a URL as the contact; the owner's e-mail stays out of the repository.
webpush.setVapidDetails('https://assuncao-lucas.github.io/gym-tracker/', publicKey, privateKey)

// the same push services as the table's check: never post anywhere else
const PUSH_HOST = /^([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type' }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method === 'GET') return Response.json({ publicKey }, { headers: cors })
  const secret = Deno.env.get('REST_ALARM_SECRET')
  if (!secret || req.headers.get('x-cron-secret') !== secret) return new Response('forbidden', { status: 403 })

  const { alarms } = (await req.json()) as { alarms: Alarm[] }
  const results = await Promise.all(
    alarms.map(async (a) => {
      const host = new URL(a.endpoint).hostname
      if (new URL(a.endpoint).protocol !== 'https:' || !PUSH_HOST.test(host)) return { host, status: -1 }
      const remind = a.kind === 'remind'
      const payload = JSON.stringify({ title: a.title ?? '😼', body: a.body ?? '', fireAt: a.fire_at, kind: remind ? 'remind' : 'rest' })
      try {
        // web-push builds the encrypted request; Deno's own fetch sends it.
        const r = webpush.generateRequestDetails({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, payload, {
          // a rest alarm is of no use late; the reminder still is, the same day
          TTL: remind ? 12 * 3600 : 60,
          urgency: remind ? 'normal' : 'high',
          // the same for every alarm of a kind, so a newer one takes the place of the one before
          topic: remind ? 'remind' : 'rest',
        })
        const res = await fetch(r.endpoint, { method: r.method, headers: r.headers, body: r.body })
        return { host, status: res.status, text: res.ok ? undefined : (await res.text()).slice(0, 200) }
      } catch (e) {
        return { host, status: 0, text: String(e).slice(0, 200) }
      }
    }),
  )
  return Response.json({ results })
})
