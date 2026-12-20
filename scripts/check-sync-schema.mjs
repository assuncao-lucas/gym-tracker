// Checks the sync schema (supabase/migrations) on a Supabase project: row-level security keeps
// users apart, and the guard trigger keeps the newest version of each row.
//
//   node scripts/check-sync-schema.mjs <project url> <publishable key>
//
// Run it against the TEST project only (pump-dev): it needs anonymous sign-ins enabled there
// (Authentication → Sign In / Providers → Allow anonymous sign-ins) to get two throwaway users,
// approved automatically by the pump-dev-only setting (see supabase/README.md), and it leaves
// their rows behind (users cannot delete rows; that is the point). It also signs up one e-mail
// account at example.com, which stays waiting for approval (the sign-up e-mail skips those).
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
    rides: { ...common, kind: 'run', started_at: now, finished_at: now + 600_000, paused_ms: 0, distance_m: 2500.5, moving_ms: 580_000, gap_m: 0, track: [[[0.00001, 0.00002, 0], [0.0001, 0.0002, 12]]] },
  }
  for (const [table, row] of Object.entries(rows)) {
    const { error } = await a.client.from(table).insert(row)
    check(`${table}: a row can be added`, !error, error?.message)
  }

  // runs are rides of their own kind (20261220150000_rides_kind.sql)
  const { data: kinds } = await a.client.from('rides').select('kind').eq('user_id', a.userId).maybeSingle()
  check('rides: a run keeps its kind', kinds?.kind === 'run', JSON.stringify(kinds))
  const { error: noKind } = await a.client.from('rides').insert({ ...rows.rides, id: `${id}-swim`, kind: 'swim' })
  check('rides: no other kind is taken', !!noKind)

  // rides (20261220120000_rides.sql) tell where one goes: check the table's own access rules
  const ride = { ...rows.rides, updated_at: now + 1000 }
  const { data: seen } = await b.client.from('rides').select('id').eq('user_id', a.userId)
  check("rides: another user cannot see them", seen?.length === 0, JSON.stringify(seen))
  const { error: added } = await b.client.from('rides').insert({ ...ride, id: `${id}-ride-b` })
  check('rides: nor add one as the first user', !!added)
  await b.client.from('rides').update({ distance_m: 1, updated_at: now + 10_000 }).eq('user_id', a.userId)
  const { data: anon } = await nobody.from('rides').select('id')
  check('rides: without signing in, nothing can be read', !anon?.length)
  const { error: erased } = await a.client.from('rides').upsert({ ...ride, deleted_at: now + 1000, distance_m: 0, track: [] }, { onConflict: 'user_id,id' })
  const { data: left } = await a.client.from('rides').select('distance_m, track').eq('user_id', a.userId).eq('id', ride.id).maybeSingle()
  check('rides: deleting one for good erases its route', !erased && left?.distance_m === 0 && left?.track?.length === 0, erased?.message ?? JSON.stringify(left))
}

// accounts by invitation (20261213120000_profiles_approval.sql)
{
  const profile = async (client, userId) =>
    (await client.from('profiles').select('status, is_admin, terms_version').eq('user_id', userId).maybeSingle()).data
  const mine = await profile(a.client, a.userId)
  check('a new account gets a profile', !!mine, 'no profile row')
  check('the throwaway users are approved (pump-dev setting)', mine?.status === 'approved', mine?.status)
  check("a user cannot see another user's profile", (await profile(b.client, a.userId)) === null)

  await a.client.from('profiles').update({ is_admin: true, status: 'approved' }).eq('user_id', a.userId)
  check('a user cannot change their own profile', (await profile(a.client, a.userId))?.is_admin === false)

  const { error: termsError } = await a.client.rpc('accept_terms', { version: 'check' })
  check('accept_terms records the version', !termsError && (await profile(a.client, a.userId))?.terms_version === 'check', termsError?.message)

  const { error: listError } = await a.client.rpc('admin_accounts')
  check('only the admin can list accounts', !!listError)
  const { error: reviewError } = await a.client.rpc('review_signup', { target: b.userId, approve: false })
  check('only the admin can review sign-ups', !!reviewError)
  check('and the attempt changed nothing', (await profile(b.client, b.userId))?.status === 'approved')

  const { data: anonProfiles } = await nobody.from('profiles').select('user_id')
  check('without signing in, no profile can be read', !anonProfiles || anonProfiles.length === 0)

  // an e-mail sign-up waits for approval and cannot sync
  const p = createClient(url, key, opts)
  const { data: signUp, error: signUpError } = await p.auth.signUp({
    email: `pump-check-${now}@example.com`,
    password: `check-${now}-Aa1!`,
    options: { data: { terms_version: 'check' } },
  })
  if (signUpError || !signUp.session) {
    check('an e-mail sign-up gets a session (Confirm email off)', false, signUpError?.message ?? 'no session')
  } else {
    const pending = await profile(p, signUp.user.id)
    check('an e-mail sign-up waits for approval', pending?.status === 'pending', pending?.status)
    check('and records the terms it accepted', pending?.terms_version === 'check', pending?.terms_version)
    const { error: pendingInsert } = await p.from('exercises').insert(exercise(signUp.user.id, { id: `${id}-pending` }))
    check('a pending account cannot write', !!pendingInsert)
    const { data: pendingRead } = await p.from('exercises').select('id')
    check('a pending account reads nothing', !pendingRead || pendingRead.length === 0)
  }
}

// deleting one's own account (20261213130000_delete_account.sql)
{
  const c = await signedInClient()
  await c.client.from('exercises').insert(exercise(c.userId, { id: `${id}-delete` }))
  const { error } = await c.client.rpc('delete_my_account')
  if (error?.code === 'PGRST202') check('delete_my_account exists (run 20261213130000_delete_account.sql)', false)
  else {
    check('an account can delete itself', !error, error?.message)
    const { error: afterError } = await c.client.from('exercises').insert(exercise(c.userId, { id: `${id}-after` }))
    check('and the deleted account can no longer write', !!afterError)
  }
  const { error: anonDelete } = await nobody.rpc('delete_my_account')
  check('without signing in, nothing can be deleted', !!anonDelete)
}

console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed')
process.exit(failures ? 1 : 0)
