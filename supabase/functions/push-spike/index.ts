// M7.0 spike (pump-dev only, deleted after the spike): sends the rest-over test pushes.
//
// GET  → { publicKey }: the VAPID public key, which the test page subscribes with.
// POST → called by the pg_cron job (supabase/spike/push-spike.sql) with the alarms it has just
//        claimed: { alarms: [{ id, sub, fire_at, called_at }] }. Each one is sent as a Web Push.
//        The answer lists each push service's reply; pg_net keeps it in net._http_response.
//
// Secrets (Edge Functions → Secrets), set by the owner, none in the repository:
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY  from `npx web-push generate-vapid-keys`
//   CRON_SECRET                          any long random text, also written in the cron job
//
// Deploy it with "Verify JWT" off: the shared secret is what lets the cron job in.

import webpush from 'npm:web-push@3.6.7'

interface Alarm {
  id: string
  sub: { endpoint: string; keys: { p256dh: string; auth: string } }
  fire_at: string
  called_at: string
}

const publicKey = Deno.env.get('VAPID_PUBLIC_KEY') ?? ''
const privateKey = Deno.env.get('VAPID_PRIVATE_KEY') ?? ''
// Apple and Google accept a URL as the contact; the owner's e-mail stays out of the repository.
webpush.setVapidDetails('https://assuncao-lucas.github.io/gym-tracker/', publicKey, privateKey)

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type' }
const clock = (iso: string | Date) =>
  new Date(iso).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour12: false })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method === 'GET') return Response.json({ publicKey }, { headers: cors })
  if (req.headers.get('x-cron-secret') !== Deno.env.get('CRON_SECRET')) {
    return new Response('forbidden', { status: 403 })
  }
  const receivedAt = new Date()
  const { alarms } = (await req.json()) as { alarms: Alarm[] }
  const results = await Promise.all(
    alarms.map(async (a) => {
      const payload = JSON.stringify({
        title: '🔔 Fim do descanso (teste) 💪',
        body: `Previsto ${clock(a.fire_at)} · servidor ${clock(a.called_at)} · enviado ${clock(new Date())}`,
      })
      try {
        // web-push builds the encrypted request; Deno's own fetch sends it.
        const r = webpush.generateRequestDetails(a.sub, payload, { TTL: 60, urgency: 'high' })
        const res = await fetch(r.endpoint, { method: r.method, headers: r.headers, body: r.body })
        return { id: a.id, status: res.status, text: res.ok ? '' : await res.text(), at: new Date().toISOString() }
      } catch (e) {
        return { id: a.id, status: 0, text: String(e), at: new Date().toISOString() }
      }
    }),
  )
  return Response.json({ receivedAt: receivedAt.toISOString(), results })
})
