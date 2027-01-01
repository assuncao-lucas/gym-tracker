import { test as base, expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { FakeServer } from './fakeServer.ts'
import { NEWS } from '../src/ui/tourSteps.ts'

/** A phone with Pump on it, and what one does with it. The app is in Portuguese, as most use it. */
export class Phone {
  readonly page: Page
  /** Errors no screen caught: any of them fails the test (see the `newPhone` fixture). */
  readonly errors: string[] = []

  constructor(page: Page) {
    this.page = page
    page.on('pageerror', (e) => this.errors.push(e.message))
  }

  async open(): Promise<void> {
    await this.page.goto('./')
    await expect(this.page.getByRole('heading', { level: 1 })).toBeVisible()
  }

  async tab(name: 'Início' | 'Treino' | 'Cárdio' | 'Histórico' | 'Exercícios' | 'Ajustes'): Promise<void> {
    // while a workout runs, its minutes come before "Treino"
    await this.page.getByRole('navigation').getByRole('button', { name }).click()
    await expect(this.page.getByRole('heading', { level: 1, name })).toBeVisible()
  }

  button(name: string | RegExp): Locator {
    return this.page.getByRole('button', { name, exact: true })
  }

  /** Says yes in the app's own dialog. */
  async confirm(label: string): Promise<void> {
    await this.page.locator('.dialog').getByRole('button', { name: label, exact: true }).click()
  }

  async startFreeWorkout(...exercises: string[]): Promise<void> {
    await this.tab('Treino')
    await this.button(/Treino livre/).click()
    await this.button('+ Adicionar exercício(s)').click()
    const picker = this.page.getByRole('dialog', { name: 'Adicionar exercícios' })
    for (const name of exercises) await picker.getByRole('button', { name, exact: true }).click()
    await picker.getByRole('button', { name: /^Adicionar/ }).last().click()
    await expect(picker).toBeHidden()
  }

  /** The card of an exercise in the workout under way. */
  exercise(name: string): Locator {
    return this.page.locator('.exercise-slot').filter({ has: this.page.getByRole('heading', { name }) })
  }

  /** Adds set `n`. A just added exercise is still scrolling into place: a tap that misses is made again, as a person would. */
  async addSet(exercise: string, n: number): Promise<void> {
    const card = this.exercise(exercise)
    await expect(async () => {
      if (!(await card.getByLabel(`Série ${n}: kg`).isVisible())) await card.getByRole('button', { name: 'Adicionar série' }).click()
      await expect(card.getByLabel(`Série ${n}: kg`)).toBeVisible({ timeout: 3000 })
    }).toPass({ timeout: 15_000 })
  }

  /** Fills an open set and ticks it. */
  async logSet(exercise: string, n: number, kg: string, reps: string): Promise<void> {
    const card = this.exercise(exercise)
    await card.getByLabel(`Série ${n}: kg`).fill(kg)
    await card.getByLabel(`Série ${n}: reps`).fill(reps)
    // a test is quicker than a finger: the ✓ only takes the tap once the reps are saved and drawn
    const typed = { weightKg: Number(kg.replace(',', '.')), reps: Number(reps) }
    await expect.poll(() => this.records('sets')).toContainEqual(expect.objectContaining(typed))
    await this.page.waitForTimeout(150)
    await card.getByRole('button', { name: `Série ${n}: Feita` }).click()
  }

  /** With every set ticked: the cards fold up then, and the button moves, so it waits for that. */
  async finishWorkout(): Promise<void> {
    await expect(this.page.getByRole('button', { name: /^Série .*: Feita$/ })).toHaveCount(0)
    await this.button('Concluir treino').click()
    await this.confirm('Concluir')
    const summary = this.page.getByRole('dialog', { name: 'Treino concluído!' })
    await summary.getByRole('button', { name: 'Fechar', exact: true }).click()
    await expect(this.page.getByRole('heading', { level: 1, name: 'Histórico' })).toBeVisible()
  }

  async logWorkout(exercise: string, kg: string, reps: string): Promise<void> {
    await this.startFreeWorkout(exercise)
    await this.logSet(exercise, 1, kg, reps)
    await this.finishWorkout()
  }

  /** The cards of the day shown in History. */
  get cards(): Locator {
    return this.page.locator('section.card:not(.calendar)')
  }

  async signIn(server: FakeServer): Promise<void> {
    await this.tab('Ajustes')
    await this.page.getByLabel('E-mail').fill(server.email)
    await this.page.getByLabel('Senha', { exact: true }).fill(server.password)
    await this.button('Entrar').click()
    await expect(this.page.getByText(server.email)).toBeVisible()
    await this.synced()
  }

  /** In Settings: waits for the sync under way. The first one takes all the built-in exercises. */
  async synced(): Promise<void> {
    await expect(this.page.getByText(/^Sincronizado às/)).toBeVisible({ timeout: 20_000 })
  }

  /** What is saved on the phone. */
  async records(table: string): Promise<Record<string, unknown>[]> {
    return this.page.evaluate(
      (table) =>
        new Promise<Record<string, unknown>[]>((resolve, reject) => {
          const open = indexedDB.open('gym-tracker')
          open.onerror = () => reject(open.error)
          open.onupgradeneeded = () => open.transaction!.abort() // the app has not made it yet
          open.onsuccess = () => {
            const all = open.result.transaction(table).objectStore(table).getAll()
            all.onsuccess = () => {
              open.result.close()
              resolve(all.result as Record<string, unknown>[])
            }
            all.onerror = () => reject(all.error)
          }
        }),
      table,
    )
  }

  /** Picks a day (YYYY-MM-DD) in the date field labelled `label` inside `scope`, with the app's calendar. */
  async pickDate(scope: Locator, label: string, day: string): Promise<void> {
    await scope.getByRole('button', { name: new RegExp(`^${label}: `) }).click()
    const picker = this.page.locator('.day-picker')
    const target = day.slice(0, 7)
    for (let i = 0; i < 48; i++) {
      const shown = (await picker.getAttribute('data-month'))!
      if (shown === target) break
      await picker.getByRole('button', { name: shown < target ? 'Próximo mês' : 'Mês anterior' }).click()
      await expect(picker).not.toHaveAttribute('data-month', shown)
    }
    await picker.locator(`[data-day="${day}"]`).click()
    await expect(picker).toBeHidden()
  }

  /** Runs a change straight on the phone's database, for a state the app itself cannot get into. */
  async putRecord(table: string, record: object): Promise<void> {
    // tried again until the app has made its database (it does so a moment after it shows)
    await expect(() => this.writeRecord(table, record)).toPass()
  }

  private async writeRecord(table: string, record: object): Promise<void> {
    await this.page.evaluate(
      ([table, record]) =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('gym-tracker')
          open.onerror = () => reject(open.error)
          open.onupgradeneeded = () => open.transaction!.abort() // the app has not made it yet
          open.onsuccess = () => {
            const tx = open.result.transaction(table, 'readwrite')
            tx.objectStore(table).put(record)
            tx.oncomplete = () => {
              open.result.close()
              resolve()
            }
            tx.onerror = () => reject(tx.error)
          }
        }),
      [table, record] as const,
    )
  }
}

interface Fixtures {
  server: FakeServer
  /**
   * Another phone, with nothing on it, talking to the same server. Without an account the app
   * allows one workout; the tests may do more (as after a sign-up sent), unless `gate` is set.
   */
  newPhone(options?: { gate?: boolean; news?: boolean }): Promise<Phone>
  phone: Phone
}

export const test = base.extend<Fixtures>({
  server: async ({}, provide) => {
    const server = new FakeServer()
    await provide(server)
    expect(server.unknown, 'requests the fake server does not know').toEqual([])
  },
  newPhone: async ({ browser, contextOptions, server }, provide) => {
    const contexts: BrowserContext[] = []
    const phones: Phone[] = []
    await provide(async ({ gate = false, news = false } = {}) => {
      const context = await (browser as Browser).newContext(contextOptions)
      contexts.push(context)
      await server.connect(context)
      // the guided tour opens by itself on a new phone
      await context.addInitScript(() => localStorage.setItem('gym-tracker.tourDone', '1'))
      // and what's new, to someone who used the app before: seen, unless the test is about it
      if (!news) await context.addInitScript((ids) => localStorage.setItem('gym-tracker.newsSeen', JSON.stringify(ids)), NEWS.map((n) => n.id))
      // the rest alarm asks for notifications after sign-in; test browsers block them
      await context.addInitScript(() => localStorage.setItem('gym-tracker.restPushOff', 'yes'))
      if (!gate) await context.addInitScript(() => localStorage.setItem('gym-tracker.accountRequested', '1'))
      const phone = new Phone(await context.newPage())
      phones.push(phone)
      await phone.open()
      return phone
    })
    for (const context of contexts) await context.close()
    expect(phones.flatMap((p) => p.errors), 'errors in the app').toEqual([])
  },
  phone: async ({ newPhone }, provide) => provide(await newPhone()),
})

export { expect }
