import { expect, test } from './phone.ts'

test('everyone has the Cardio tab, with no account too', async ({ phone }) => {
  await phone.tab('Cárdio')
  await expect(phone.button('Iniciar')).toBeVisible()
})

test('cardio in the week plan: done by any ride or run, and kept with the account, as the first day of the week', async ({ phone, server, newPhone }) => {
  const { page } = phone
  await phone.signIn(server)
  const now = Date.now()
  // the phone's day (its time zone is the test's, not this computer's)
  const weekday = await page.evaluate(() => new Intl.DateTimeFormat('pt-BR', { weekday: 'long' }).format(Date.now()))
  await phone.putRecord('routines', { id: 'a', name: 'Treino A', exerciseIds: [], createdAt: 1, updatedAt: 1 })
  await page.reload()
  await phone.tab('Início')

  await phone.button('📅 Programação da semana').click()
  const plan = page.getByRole('dialog', { name: 'Programação da semana' })
  await plan.getByRole('combobox', { name: new RegExp(`Adicionar em ${weekday}`, 'i') }).selectOption('Cárdio')
  await plan.getByLabel('Começar a semana na segunda').check()
  await plan.getByRole('button', { name: 'Salvar' }).click()
  await expect(plan.getByText('Planejamento salvo')).toBeVisible()
  await plan.getByRole('button', { name: 'Fechar', exact: true }).last().click()

  const card = page.getByRole('region', { name: 'Hoje' })
  await card.getByRole('button', { name: 'Iniciar Cárdio' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Cárdio' })).toBeVisible()

  // the settings are sent a moment after they change
  await expect.poll(() => server.prefs()['gym-tracker.cardioPlan']).toContain('weekdays')
  const other = await newPhone()
  await other.signIn(server)
  await other.tab('Início')
  await expect(other.page.getByRole('button', { name: 'Iniciar Cárdio' })).toBeVisible()
  await other.button('📅 Programação da semana').click()
  await expect(other.page.getByLabel('Começar a semana na segunda')).toBeChecked()

  await phone.putRecord('rides', { id: 'run', kind: 'run', startedAt: now, finishedAt: now + 1, pausedMs: 0, movingMs: 720_000, gapM: 0, distanceM: 2500, track: [], updatedAt: now })
  await page.reload()
  await phone.tab('Início')
  await expect(card).toContainText('1 programado · 1 feito')
  await expect(card).toContainText('Tudo feito por hoje!')
  await expect(page.locator('.week-progress')).toContainText('cárdio: 1 de 1')

  // signing out and removing the phone's data takes the plan too; the account keeps it
  await other.page.getByRole('dialog', { name: 'Programação da semana' }).getByRole('button', { name: 'Fechar', exact: true }).last().click()
  await other.tab('Ajustes')
  await other.button('Sair').click()
  await other.page.getByRole('dialog').getByRole('button', { name: /Sair e apagar deste celular/ }).click()
  await other.tab('Início')
  await expect(other.page.getByRole('button', { name: 'Iniciar Cárdio' })).toHaveCount(0)
  await expect(other.button('📅 Programação da semana')).toHaveCount(0)
  expect(await other.page.evaluate(() => [localStorage.getItem('gym-tracker.cardioPlan'), localStorage.getItem('gym-tracker.weekFromSunday')])).toEqual([null, null])
  await other.signIn(server)
  await other.tab('Início')
  await expect(other.page.getByRole('button', { name: 'Iniciar Cárdio' })).toBeVisible()
})

for (const { name, icon, kind } of [
  { name: 'Pedalada', icon: '🚲', kind: 'bike' },
  { name: 'Corrida', icon: '🏃', kind: 'run' },
]) {
  test(`measures by GPS, finishes and saves: ${name}`, async ({ phone, server }) => {
    const { page } = phone
    const context = page.context()
    await context.grantPermissions(['geolocation'])
    await context.setGeolocation({ latitude: 0, longitude: 0, accuracy: 5 })
    // Playwright's WebKit tells the time of a made-up reading in microseconds, not milliseconds
    await page.addInitScript(() => {
      const watch = navigator.geolocation.watchPosition.bind(navigator.geolocation)
      navigator.geolocation.watchPosition = (ok, ...rest) =>
        watch(({ coords, timestamp }) => ok({ coords, timestamp: timestamp > 1e14 ? timestamp / 1000 : timestamp } as GeolocationPosition), ...rest)
    })
    await page.reload()
    await phone.signIn(server)

    await phone.tab('Cárdio')
    await page.getByRole('button', { name }).click()
    await page.getByLabel('Proteger contra toques').uncheck()
    await phone.button('Iniciar').click()
    // 22 m a step, at some 20 m/s
    for (let i = 1; i <= 7; i++) {
      await page.waitForTimeout(1100)
      await context.setGeolocation({ latitude: i * 0.0002, longitude: 0, accuracy: 5 })
    }
    await expect(page.getByText('GPS funcionando')).toBeVisible()
    await expect(page.locator('.ride-distance')).toHaveText(/^0,(0[4-9]|1\d) km$/)

    // closed halfway, it comes back by itself
    // (it is saved every few seconds)
    await expect.poll(async () => Number((await phone.records('rides'))[0].distanceM)).toBeGreaterThan(50)
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Cárdio' })).toBeVisible()
    await expect(page.locator('.ride-distance')).toHaveText(/^0,(0[4-9]|1\d) km$/)

    // on the start screen, it is the one going on, with the way back to it
    await phone.tab('Início')
    await page.getByRole('button', { name: `Continuar ${name.toLowerCase()}` }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Cárdio' })).toBeVisible()

    await phone.button('Terminar').click()
    await phone.confirm('Terminar')
    const summary = page.getByRole('dialog', { name: `${name} concluída!` })
    await summary.getByRole('button', { name: 'Fechar', exact: true }).last().click()
    await expect(page.getByRole('heading', { level: 1, name: 'Histórico' })).toBeVisible()
    await expect(phone.cards).toContainText(icon)
    await expect(phone.cards).toContainText(/km\/h · \d:\d\d min\/km/)
    await expect.poll(() => server.rows('rides')).toMatchObject([{ kind }])

    await phone.cards.first().locator('.history-open').click()
    await phone.button(`Excluir ${name.toLowerCase()}`).click()
    await phone.confirm('Excluir')
    await phone.button('Lixeira (1)').click()
    await expect(page.getByRole('dialog', { name: 'Lixeira' })).toContainText(`${icon} ${name}`)
  })
}

test("today's card on the start screen lists the day's rides and runs", async ({ phone }) => {
  const { page } = phone
  const now = Date.now()
  // the phone's day (its time zone is the test's, not this computer's)
  const today = await page.evaluate(() => new Date().getDay())
  const ride = { pausedMs: 0, movingMs: 720_000, gapM: 0, track: [], updatedAt: now }
  await phone.putRecord('routines', { id: 'a', name: 'Treino A', exerciseIds: [], weekdays: [today], createdAt: 1, updatedAt: 1 })
  await phone.putRecord('rides', { ...ride, id: 'old', startedAt: now - 2 * 86_400_000, finishedAt: now - 2 * 86_400_000 + 1, distanceM: 9000 })
  await phone.putRecord('rides', { ...ride, id: 'bike', startedAt: now, finishedAt: now + 1, distanceM: 4100 })
  await phone.putRecord('rides', { ...ride, id: 'run', kind: 'run', startedAt: now + 2, finishedAt: now + 3, distanceM: 2500 })
  await page.reload()

  await phone.tab('Início')
  const card = page.getByRole('region', { name: 'Hoje' })
  await expect(card.getByRole('listitem')).toHaveText([/Pedalada · 4,1 km/, /Corrida · 2,5 km/])
  // they do not tick off the plan
  await expect(card).toContainText('1 programado · 2 feitos')
  await expect(card.getByRole('button', { name: 'Iniciar Treino A' })).toBeVisible()
  await card.getByRole('button', { name: 'Abrir o resumo de Corrida' }).click()
  await expect(page.getByRole('dialog', { name: 'Corrida' })).toContainText('2,5 km')
})
