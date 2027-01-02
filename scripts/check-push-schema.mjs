// Checks the rest-alarm schema (supabase/migrations/20261218120000_rest_alarms.sql) on a Supabase
// project: each account sees and changes only its own phones, and the table takes only the
// browsers' push services and near alarms.
//
//   node scripts/check-push-schema.mjs <project url> <publishable key>
//
// Run it against the TEST project only (pump-dev), set up as for check-sync-schema.mjs (anonymous
// sign-ins on, approved automatically there). It deletes the rows it adds.
import { createClient } from '@supabase/supabase-js'

const [url, key] = process.argv.slice(2)
if (!url || !key) {
  console.error('usage: node scripts/check-push-schema.mjs <project url> <publishable key>')
  process.exit(2)
}

const opts = { auth: { persistSession: false, autoRefreshToken: false } }
let failures = 0
function check(name, ok, detail = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !detail ? '' : `: ${detail}`}`)
  if (!ok) failures++
}

async function signedInClient() {
  const client = createClient(url, key, opts)
  const { data, error } = await client.auth.signInAnonymously()
  if (error) throw new Error(`anonymous sign-in failed (is it enabled on this project?): ${error.message}`)
  return { client, userId: data.user.id }
}

const device = `check-${Date.now()}`
const row = (userId, fields = {}) => ({
  user_id: userId,
  device_id: device,
  endpoint: 'https://web.push.apple.com/check-endpoint',
  p256dh: 'BCheckKeyCheckKeyCheckKey',
  auth: 'checkAuth',
  ...fields,
})
const inSeconds = (s) => new Date(Date.now() + s * 1000).toISOString()

const a = await signedInClient()
const b = await signedInClient()
const nobody = createClient(url, key, opts)

{
  const { error } = await a.client.from('push_devices').upsert(row(a.userId))
  check('a user can save a phone', !error, error?.message)
  const { data } = await a.client.from('push_devices').select('device_id').eq('device_id', device)
  check('and read it back', data?.length === 1)
}
{
  const { error } = await a.client.from('push_devices').update({ fire_at: inSeconds(60), title: 't', body: 'b' }).eq('device_id', device)
  check('and set an alarm on it', !error, error?.message)
  const far = await a.client.from('push_devices').update({ fire_at: inSeconds(2 * 3600) }).eq('device_id', device)
  check('but not one hours ahead', !!far.error)
}
{
  // the weekly reminder (20270101120000_weekly_reminder.sql)
  const { error } = await a.client.from('push_devices').update({ remind_title: 't', remind_body: 'b' }).eq('device_id', device)
  check('and the weekly reminder’s text', !error, error?.message)
  const sent = await a.client.from('push_devices').update({ reminded_at: new Date().toISOString() }).eq('device_id', device)
  check('but not when it was sent', !!sent.error)
  const again = await a.client.from('push_devices').upsert(row(a.userId))
  check('saving the subscription again still works', !again.error, again.error?.message)
}
{
  const { data } = await b.client.from('push_devices').select('device_id').eq('user_id', a.userId)
  check("another user cannot see a's phones", data?.length === 0)
  const { data: changed } = await b.client.from('push_devices').update({ fire_at: inSeconds(5) }).eq('user_id', a.userId).select()
  check("nor set alarms on them", !changed?.length)
  const { error } = await b.client.from('push_devices').insert(row(a.userId, { device_id: `${device}-b` }))
  check("nor add a phone to a's account", !!error)
}
{
  const { error } = await nobody.from('push_devices').insert(row(a.userId, { device_id: `${device}-n` }))
  check('nobody signed out can add a phone', !!error)
  const { data } = await nobody.from('push_devices').select('device_id')
  check('nor read any', !data?.length)
}
{
  const { error } = await a.client
    .from('push_devices')
    .upsert(row(a.userId, { device_id: `${device}-x`, endpoint: 'https://example.com/not-a-push-service' }))
  check('only push services are taken as endpoints', !!error)
  const http = await a.client
    .from('push_devices')
    .upsert(row(a.userId, { device_id: `${device}-y`, endpoint: 'http://web.push.apple.com/plain-http' }))
  check('and only over https', !!http.error)
}
{
  const { error } = await a.client.rpc('send_due_rest_alarms')
  check('users cannot run the sending job', !!error)
}
{
  await a.client.from('push_devices').delete().eq('device_id', device)
  const { data } = await a.client.from('push_devices').select('device_id').eq('device_id', device)
  check('a user can remove a phone', data?.length === 0)
}

console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed')
process.exit(failures ? 1 : 0)
