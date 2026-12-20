import { readFile } from 'node:fs/promises'
import { expect, test } from './phone.ts'

test('a screen that fails says so; the other tabs and the backup go on working', async ({ phone }, info) => {
  const { page } = phone
  await phone.logWorkout('Supino reto com barra', '60', '10')
  // a date no calendar has: drawing it throws
  await phone.putRecord('workouts', { id: 'broken', startedAt: 9e15, finishedAt: 9e15, updatedAt: 1 })
  await page.reload()
  await phone.tab('Histórico')
  const crash = page.getByRole('alert')
  await expect(crash).toContainText('Algo deu errado')
  await expect(crash).toContainText('as outras abas continuam')

  const download = page.waitForEvent('download')
  await crash.getByRole('button', { name: 'Exportar backup' }).click()
  const path = info.outputPath('backup.json')
  await (await download).saveAs(path)
  expect(JSON.parse(await readFile(path, 'utf8')).sets).toMatchObject([{ weightKg: 60 }])

  await phone.tab('Treino')
  await expect(crash).toBeHidden()
  await phone.startFreeWorkout('Agachamento livre')
  await phone.tab('Ajustes')
  await expect(page.getByText('Erros registrados neste celular')).toBeVisible()
  await page.getByRole('button', { name: 'Limpar' }).click()
  await expect(page.getByText('Erros registrados neste celular')).toBeHidden()
})

test('an error around the whole app leaves a way out, not a blank page', async ({ phone }) => {
  const { page } = phone
  await phone.logWorkout('Supino reto com barra', '60', '10')
  await page.addInitScript(() => {
    if (sessionStorage.getItem('mended')) return
    const get = Storage.prototype.getItem
    Storage.prototype.getItem = function (key) {
      if (key === 'gym-tracker.restSeconds') throw new Error('broken on purpose')
      return get.call(this, key)
    }
  })
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Algo deu errado')
  await expect(phone.button('Exportar backup')).toBeEnabled()
  await page.evaluate(() => sessionStorage.setItem('mended', '1'))
  await phone.button('Recarregar').click()
  await expect(page.getByRole('navigation')).toBeVisible()
  await phone.tab('Histórico')
  await expect(phone.cards).toHaveCount(1)
})

test('when the app’s own code does not load, there is a message and a button', async ({ phone }) => {
  const { page } = phone
  await page.route('**/assets/index-*.js', (route) => route.abort())
  await page.reload()
  await expect(page.getByText('O Pump não conseguiu abrir')).toBeVisible()
  await page.unroute('**/assets/index-*.js')
  await page.getByRole('button', { name: 'Tentar de novo' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Início' })).toBeVisible()
})
