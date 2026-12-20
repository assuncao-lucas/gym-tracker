import { expect, test } from './phone.ts'

// the only test with the service worker: it would hide the others' requests from the fake server
test.use({ contextOptions: async ({ contextOptions }, provide) => provide({ ...contextOptions, serviceWorkers: 'allow' }) })

test('once installed, opens with no network and keeps logging', async ({ phone, browserName }) => {
  test.skip(browserName !== 'chromium', 'Playwright only drives service workers in Chromium')
  const { page } = phone
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    if (registration.active?.state !== 'activated') await new Promise((r) => registration.active?.addEventListener('statechange', r, { once: true }))
  })
  await page.context().setOffline(true)
  await page.reload()
  await phone.logWorkout('Supino reto com barra', '60', '10')
  await expect(phone.cards).toContainText(/600\skg/)
})
