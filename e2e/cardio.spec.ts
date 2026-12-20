import { expect, test } from './phone.ts'

test('only the owner has the Cardio tab', async ({ phone, server }) => {
  await expect(phone.button('Cárdio')).toHaveCount(0)
  await phone.signIn(server)
  await expect(phone.button('Cárdio')).toHaveCount(0)
})

for (const { name, icon, kind } of [
  { name: 'Pedalada', icon: '🚲', kind: 'bike' },
  { name: 'Corrida', icon: '🏃', kind: 'run' },
]) {
  test(`measures by GPS, finishes and saves: ${name}`, async ({ phone, server }) => {
    server.admin = true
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

    await phone.button('Terminar').click()
    await phone.confirm('Terminar')
    const summary = page.getByRole('dialog', { name: `${name} concluída!` })
    await summary.getByRole('button', { name: 'Fechar', exact: true }).last().click()
    await expect(page.getByRole('heading', { level: 1, name: 'Histórico' })).toBeVisible()
    await expect(phone.cards).toContainText(icon)
    await expect(phone.cards).toContainText(/km\/h · \d:\d\d min\/km/)
    await expect.poll(() => server.rows('rides')).toMatchObject([{ kind }])

    await phone.button(`Excluir ${name.toLowerCase()}`).click()
    await phone.confirm('Excluir')
    await phone.button('Lixeira (1)').click()
    await expect(page.getByRole('dialog', { name: 'Lixeira' })).toContainText(`${icon} ${name}`)
  })
}
