import { readFile } from 'node:fs/promises'
import { expect, test } from './phone.ts'

test('a deleted workout goes to the trash and comes back', async ({ phone }) => {
  const { page } = phone
  await phone.logWorkout('Supino reto com barra', '60', '10')
  await phone.cards.first().locator('.history-open').click()
  await phone.button('Excluir treino').click()
  await phone.confirm('Excluir')
  await expect(phone.cards).toHaveCount(0)

  await phone.button('Lixeira (1)').click()
  const trash = page.getByRole('dialog', { name: 'Lixeira' })
  await expect(trash).toContainText('Supino reto com barra')
  await trash.getByRole('button', { name: 'Restaurar' }).click()
  await expect(trash).toBeHidden()
  await expect(phone.cards).toContainText(/600\skg/)
})

test('a backup exported on one phone restores on another', async ({ phone, newPhone }, info) => {
  await phone.logWorkout('Supino reto com barra', '60', '10')
  await phone.tab('Ajustes')
  // a desktop browser downloads; the phone's share sheet cannot be driven by a test
  const download = phone.page.waitForEvent('download')
  await phone.button('Exportar backup').click()
  const path = info.outputPath('backup.json')
  await (await download).saveAs(path)
  expect(JSON.parse(await readFile(path, 'utf8'))).toMatchObject({ app: 'gym-tracker', workouts: [{}], sets: [{ weightKg: 60, reps: 10 }] })

  const other = await newPhone()
  await other.tab('Ajustes')
  const restore = async () => {
    await other.page.locator('.backup input[type=file]').first().setInputFiles(path)
    await other.confirm('Importar')
  }
  await restore()
  await expect(other.page.getByText('Restaurado: 1 treinos novos')).toBeVisible()
  await restore()
  await expect(other.page.getByText('não tem nada que já não esteja')).toBeVisible()
  await other.tab('Histórico')
  await expect(other.cards).toHaveCount(1)
  await expect(other.cards).toContainText(/600\skg/)
})

test('a file that is not a backup changes nothing', async ({ phone }) => {
  await phone.tab('Ajustes')
  await phone.page.locator('.backup input[type=file]').first().setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') })
  await expect(phone.page.getByText('não é um backup do Pump')).toBeVisible()
})
