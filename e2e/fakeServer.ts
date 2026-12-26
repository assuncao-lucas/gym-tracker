import type { BrowserContext, Route } from '@playwright/test'
import { TERMS_VERSION } from '../src/i18n/terms.ts'

type Row = Record<string, unknown> & { id: string; updated_at: number; server_updated_at?: string }

/**
 * Stands in for Supabase: one approved account, and the sync tables with the rules of
 * supabase/migrations (the newest `updated_at` wins; the server stamps what it takes). The build
 * under test only knows an address that does not exist (.env.e2e), so nothing can reach the real
 * projects, and a request this does not know fails the test.
 */
export class FakeServer {
  readonly email = 'e2e@example.com'
  password = 'Uma-senha-123'
  /** The account's sign-up, as the owner left it. */
  status: 'approved' | 'pending' | 'rejected' = 'approved'
  offline = false
  readonly unknown: string[] = []
  /** The scope of each sign-out asked for ('local', 'others' or 'global'). */
  readonly signOuts: string[] = []
  private readonly userId = '00000000-0000-4000-8000-000000000001'
  private readonly tables = new Map<string, Map<string, Row>>()
  private metadata: Record<string, unknown> = {}
  private clock = Date.UTC(2026, 0, 1)

  rows(table: string): Row[] {
    return [...(this.tables.get(table)?.values() ?? [])]
  }

  /** The settings kept in the account. */
  prefs(): Record<string, string> {
    return (this.metadata.prefs as { values?: Record<string, string> } | undefined)?.values ?? {}
  }

  /** Makes a phone (a browser context) talk to this server. */
  async connect(context: BrowserContext): Promise<void> {
    await context.route('https://pump-e2e.invalid/**', (route) => this.answer(route))
  }

  private user() {
    return { id: this.userId, aud: 'authenticated', role: 'authenticated', email: this.email, user_metadata: this.metadata, app_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
  }

  private async answer(route: Route): Promise<void> {
    if (this.offline) return route.abort('internetdisconnected')
    const request = route.request()
    const method = request.method()
    const url = new URL(request.url())
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }
    const reply = (body: unknown, status = 200) => route.fulfill({ status, headers, json: body })
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers })
    const path = url.pathname

    if (path === '/auth/v1/token') {
      const sent = request.postDataJSON() as { email?: string; password?: string; refresh_token?: string }
      if (!sent.refresh_token && (sent.email !== this.email || sent.password !== this.password))
        return reply({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400)
      const expires_at = Math.floor(Date.now() / 1000) + 3600
      const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
      const access_token = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: this.userId, role: 'authenticated', exp: expires_at })}.e2e`
      return reply({ access_token, token_type: 'bearer', expires_in: 3600, expires_at, refresh_token: 'e2e', user: this.user() })
    }
    if (path === '/auth/v1/user') {
      if (method === 'PUT') {
        const sent = request.postDataJSON() as { data?: object; password?: string }
        this.metadata = { ...this.metadata, ...sent.data }
        if (sent.password) this.password = sent.password
      }
      return reply(this.user())
    }
    if (path === '/auth/v1/logout') {
      this.signOuts.push(url.searchParams.get('scope') ?? 'global')
      return route.fulfill({ status: 204, headers })
    }
    if (path === '/rest/v1/profiles') return this.single(reply, request.headers().accept, { status: this.status, is_admin: false, terms_version: TERMS_VERSION })


    const table = /^\/rest\/v1\/(exercises|workouts|workout_exercises|sets|routines|rides)$/.exec(path)?.[1]
    if (table && method === 'GET') {
      const since = url.searchParams.get('server_updated_at')?.replace('gt.', '')
      const offset = Number(url.searchParams.get('offset') ?? 0)
      const limit = Number(url.searchParams.get('limit') ?? 1000)
      const rows = this.rows(table)
        .filter((r) => !since || Date.parse(r.server_updated_at!) > Date.parse(since))
        .sort((a, b) => Date.parse(a.server_updated_at!) - Date.parse(b.server_updated_at!))
      return reply(rows.slice(offset, offset + limit))
    }
    if (table && method === 'POST') {
      if (!this.tables.has(table)) this.tables.set(table, new Map())
      const stored = this.tables.get(table)!
      for (const row of request.postDataJSON() as Row[]) {
        const old = stored.get(row.id)
        if (old && row.updated_at <= old.updated_at) continue
        stored.set(row.id, { ...row, server_updated_at: new Date((this.clock += 1000)).toISOString() })
      }
      return route.fulfill({ status: 201, headers })
    }
    this.unknown.push(`${method} ${path}`)
    return reply({ message: 'not known to the fake server' }, 500)
  }

  private single(reply: (body: unknown) => Promise<void>, accept: string | undefined, row: object) {
    return reply(accept?.includes('vnd.pgrst.object') ? row : [row])
  }
}
