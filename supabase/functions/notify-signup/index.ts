// Sends the owner an e-mail when someone creates an account, so it can be approved in the app
// (Settings → Accounts). Called by a Database Webhook on inserts into public.profiles; see
// supabase/README.md for the set-up.
//
// Secrets (Edge Functions → Secrets), all set by the owner, none in the repository:
//   RESEND_API_KEY  the Resend API key
//   NOTIFY_EMAIL    where the notice goes (with Resend's test sender: the Resend account's e-mail)
//   WEBHOOK_SECRET  any long random text, also sent by the webhook in the x-webhook-secret header
//
// Deploy it with "Verify JWT" off: the shared secret is what lets the webhook in.

interface ProfileRecord {
  email: string | null
  status: string
  created_at: string
}

const APP_URL = 'https://assuncao-lucas.github.io/gym-tracker/'

Deno.serve(async (req) => {
  if (req.headers.get('x-webhook-secret') !== Deno.env.get('WEBHOOK_SECRET')) {
    return new Response('forbidden', { status: 403 })
  }
  const { type, table, record } = (await req.json()) as { type: string; table: string; record: ProfileRecord }
  // Only new accounts waiting for approval. Addresses at example.com are the schema check's.
  if (type !== 'INSERT' || table !== 'profiles' || record.status !== 'pending' || !record.email) {
    return new Response('skipped')
  }
  if (record.email.endsWith('@example.com')) return new Response('skipped (test account)')

  const when = new Date(record.created_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: 'Pump <onboarding@resend.dev>',
      to: [Deno.env.get('NOTIFY_EMAIL')],
      subject: `Pump: novo cadastro de ${record.email}`,
      text:
        `${record.email} criou uma conta no Pump em ${when} e está aguardando aprovação.\n\n` +
        `Para aprovar ou recusar, abra o app com a sua conta: Ajustes → Contas.\n${APP_URL}\n`,
    }),
  })
  if (!res.ok) return new Response(`resend: ${res.status} ${await res.text()}`, { status: 502 })
  return new Response('sent')
})
