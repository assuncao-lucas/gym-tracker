// Puts a backup (M6.5) back into a Supabase project. See docs/restore.md.
//
//   node scripts/backup/restore.mjs <pump|pump-dev> <data.sql.gz.age> --key <pump-backup.key>
//   node scripts/backup/restore.mjs pump-dev --empty     (after a drill: deletes every row there)
//
// It REPLACES everything in the project: all its accounts and rows are deleted, then the backup's
// are loaded, in one transaction (if anything fails, the project stays as it was). The tables must
// exist already (supabase/migrations). It asks for the database password, and the decrypted data
// is never written to disk.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { parseArgs } from 'node:util'
import { gunzipSync } from 'node:zlib'
import pg from 'pg'

const fail = (message) => {
  console.error(message)
  process.exit(1)
}

const { values, positionals } = parseArgs({ allowPositionals: true, options: { key: { type: 'string' }, empty: { type: 'boolean' } } })
const [name, file] = positionals
const projects = JSON.parse(readFileSync(new URL('./projects.json', import.meta.url), 'utf8'))
const project = Object.hasOwn(projects, name ?? '') ? projects[name] : undefined
if (!project || (values.empty ? !!file : !file || !values.key)) {
  fail('usage: node scripts/backup/restore.mjs <pump|pump-dev> <data.sql.gz.age> --key <pump-backup.key>\n       node scripts/backup/restore.mjs pump-dev --empty')
}
if (values.empty && name !== 'pump-dev') fail('--empty is only for pump-dev')

/** Asks on the terminal; hidden: what is typed (or pasted) is not shown. */
function ask(question, hidden = false) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY })
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close()
      if (hidden) process.stdout.write('\n')
      resolve(answer.trim())
    })
    if (hidden) rl._writeToOutput = () => {}
  })
}

function readBackup() {
  // age asks for the key's passphrase itself, if it has one
  const age = spawnSync('age', ['--decrypt', '--identity', values.key, file], { stdio: ['inherit', 'pipe', 'inherit'], maxBuffer: 2 ** 30 })
  if (age.error) fail(`could not run age (winget install FiloSottile.age): ${age.error.message}`)
  if (age.status !== 0) fail('age could not decrypt the backup')
  const sql = gunzipSync(age.stdout).toString('utf8')
  const counts = /\n-- counts: (\{.*\})\s*$/.exec(sql)
  if (!counts) fail('not a whole backup: its last line, with the counts, is missing')
  // pg_dump wraps the script in two psql-only commands, with a random word of its own
  const word = /^\\restrict (\S+)\s*$/m.exec(sql)?.[1]
  const plain = word ? sql.replace(`\\restrict ${word}`, '').replace(`\\unrestrict ${word}`, '') : sql
  return { sql: plain, counts: JSON.parse(counts[1]) }
}

const quoted = (table) => table.split('.').map((part) => `"${part.replaceAll('"', '""')}"`).join('.')

async function countRows(client, tables) {
  const counts = {}
  for (const t of tables) counts[t] = Number((await client.query(`select count(*) as n from ${quoted(t)}`)).rows[0].n)
  return counts
}

const backup = values.empty ? undefined : readBackup()
const password = await ask(`Database password of ${name} (not shown): `, true)
const local = project.host === '127.0.0.1'
const client = new pg.Client({
  host: project.host,
  port: project.port ?? 5432,
  user: local ? 'postgres' : `postgres.${project.ref}`,
  database: 'postgres',
  password,
  ssl: local ? false : { rejectUnauthorized: false },
})
await client.connect().catch((e) => fail(`could not connect to ${name}: ${e.message}`))

const here = (await client.query(`select 'public.' || tablename as t from pg_tables where schemaname = 'public' order by 1`)).rows.map((r) => r.t)
const tables = ['auth.users', 'auth.identities', ...here]
const missing = backup ? Object.keys(backup.counts).filter((t) => !tables.includes(t)) : []
if (missing.length) fail(`${name} does not have these tables; run the migrations first: ${missing.join(', ')}`)

const before = await countRows(client, tables)
console.log(`\nRows in ${name}${backup ? ', now → in the backup' : ''}:`)
for (const t of tables) console.log(`  ${t.padEnd(28)} ${before[t]}${backup ? ` → ${backup.counts[t] ?? 0}` : ''}`)
console.log(`\nEverything now in ${name} will be DELETED${backup ? ' and replaced by the backup' : ''}. This cannot be undone.`)
if ((await ask(`Type the project's name (${name}) to go on: `)) !== name) fail('cancelled: nothing was changed')

try {
  await client.query('begin')
  // first with the triggers on: deleting the accounts takes their sessions and rows along
  await client.query('delete from auth.users')
  for (const t of here) await client.query(`delete from ${quoted(t)}`)
  if (backup) {
    // the triggers off: no new-account profile, no sign-up e-mail, server times kept
    await client.query('set local session_replication_role = replica')
    await client.query(backup.sql)
  }
  const after = await countRows(client, tables)
  const wrong = tables.filter((t) => after[t] !== (backup?.counts[t] ?? 0))
  if (wrong.length) throw new Error(`the counts do not match: ${wrong.join(', ')}`)
  await client.query('commit')
  console.log(backup ? `\nDone: ${name} now has the backup, and every count matches.` : `\nDone: ${name} is empty.`)
} catch (e) {
  await client.query('rollback').catch(() => {})
  console.error(`\nFailed, nothing was changed: ${e.message}`)
  process.exitCode = 1
} finally {
  await client.end()
}
process.exit() // the terminal's input may still be open
