// Checks the sync schema (supabase/migrations) on a Supabase project: row-level security keeps
// users apart, and the guard trigger keeps the newest version of each row.
//
//   node scripts/check-sync-schema.mjs <project url> <publishable key>
//
// Run it against the TEST project only (pump-dev): it needs anonymous sign-ins enabled there
// (Authentication → Sign In / Providers → Allow anonymous sign-ins) to get two throwaway users,
// and it leaves their rows behind (users cannot delete rows; that is the point).
import { createClient } from '@supabase/supabase-js'

const [url, key] = process.argv.slice(2)
if (!url || !key) {
  console.error('usage: node scripts/check-sync-schema.mjs <project url> <publishable key>')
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

const now = Date.now()
const id = `check-${now}`
const exercise = (userId, fields = {}) => ({
  user_id: userId,
  id,
  name: 'Check exercise',
  muscle_group: 'other',
  created_at: now,
  updated_at: now,
  ...fields,
})
const readName = async (client, userId) =>
  (await client.from('exercises').select('name').eq('user_id', userId).eq('id', id).maybeSingle()).data?.name

const a = await signedInClient()
const b = await signedInClient()
const nobody = createClient(url, key, opts)

// writing and reading your own rows
{
  const { error } = await a.client.from('exercises').insert(exercise(a.userId))
  check('a user can add a row', !error, error?.message)
  check('and read it back', (await readName(a.client, a.userId)) === 'Check exercise')
}

// users are kept apart
{
  const { data } = await b.client.from('exercises').select('id').eq('user_id', a.userId)
  check("another user cannot see it", data?.length === 0, JSON.stringify(data))

  const { error } = await b.client.from('exercises').insert(exercise(a.userId, { id: `${id}-b` }))
  check("another user cannot add rows as the first user", !!error)

  await b.client.from('exercises').update({ name: 'Hacked', updated_at: now + 10_000 }).eq('user_id', a.userId).eq('id', id)
  check("another user cannot change the first user's row", (await readName(a.client, a.userId)) === 'Check exercise')

  const { error: ownError } = await b.client.from('exercises').insert(exercise(b.userId))
  check('the same id can exist for another user', !ownError, ownError?.message)
  check("and that does not touch the first user's row", (await readName(a.client, a.userId)) === 'Check exercise')

  const { data: anon, error: anonError } = await nobody.from('exercises').select('id')
  check('without signing in, nothing can be read', !!anonError || anon?.length === 0)
  const { error: anonInsert } = await nobody.from('exercises').insert(exercise(a.userId, { id: `${id}-anon` }))
  check('without signing in, nothing can be written', !!anonInsert)
}

// the newest version wins
{
  const push = (fields) => a.client.from('exercises').upsert(exercise(a.userId, fields), { onConflict: 'user_id,id' })

  await push({ name: 'Newer', updated_at: now + 1000 })
  check('a newer version replaces the row', (await readName(a.client, a.userId)) === 'Newer')

  const { error } = await push({ name: 'Older', updated_at: now + 500 })
  check('pushing an older version is not an error', !error, error?.message)
  check('but does not replace the newer row', (await readName(a.client, a.userId)) === 'Newer')

  await push({ name: 'Same time', updated_at: now + 1000 })
  check('a version with the same time does not replace it either', (await readName(a.client, a.userId)) === 'Newer')

  const { data: before } = await a.client.from('exercises').select('server_updated_at').eq('id', id).eq('user_id', a.userId).single()
  await push({ name: 'Soft-deleted', updated_at: now + 2000, deleted_at: now + 2000 })
  const { data: after } = await a.client.from('exercises').select('name, deleted_at, server_updated_at').eq('id', id).eq('user_id', a.userId).single()
  check('a soft delete syncs like any change', after?.deleted_at === now + 2000 && after?.name === 'Soft-deleted')
  check('accepted writes move the pull cursor forward', !!before && !!after && after.server_updated_at > before.server_updated_at)
}

// rows are never hard-deleted, and built-ins are unique per user
{
  await a.client.from('exercises').delete().eq('user_id', a.userId).eq('id', id)
  check('rows cannot be deleted', (await readName(a.client, a.userId)) === 'Soft-deleted')

  const builtin = (n) => exercise(a.userId, { id: `${id}-builtin-${n}`, builtin_key: 'benchPress', name: null })
  const { error: first } = await a.client.from('exercises').insert(builtin(1))
  const { error: second } = await a.client.from('exercises').insert(builtin(2))
  check('one row per built-in exercise per user', !first && !!second, first?.message)
}

// every table accepts a row of its shape
{
  const common = { user_id: a.userId, id: `${id}-shape`, updated_at: now }
  const rows = {
    workouts: { ...common, started_at: now, finished_at: now + 3_600_000, notes: 'n' },
    workout_exercises: { ...common, workout_id: 'w', exercise_id: 'e', sort_order: 0 },
    sets: { ...common, workout_id: 'w', workout_exercise_id: 'we', exercise_id: 'e', sort_order: 0, weight_kg: 82.5, reps: 8, pending: true, created_at: now },
    routines: { ...common, name: 'Treino A', exercise_ids: ['e1', 'e2'], created_at: now },
  }
  for (const [table, row] of Object.entries(rows)) {
    const { error } = await a.client.from(table).insert(row)
    check(`${table}: a row can be added`, !error, error?.message)
  }
}

console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed')
process.exit(failures ? 1 : 0)
