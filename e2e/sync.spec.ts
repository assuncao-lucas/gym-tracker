import { expect, test } from './phone.ts'

test('a workout logged on one phone shows on the other, and a deletion too', async ({ phone, newPhone, server }) => {
  await phone.signIn(server)
  await phone.logWorkout('Supino reto com barra', '60', '10')
  await expect.poll(() => server.rows('workouts').filter((w) => w.finished_at).length).toBe(1)

  const other = await newPhone()
  await other.signIn(server)
  await other.tab('Histórico')
  await expect(other.cards).toContainText(/600\skg/)
  // the built-in exercises of both phones are the same ones
  const names = server.rows('exercises').map((e) => e.builtin_key)
  expect(new Set(names).size).toBe(names.length)

  await other.cards.first().locator('.history-open').click()
  await other.button('Excluir treino').click()
  await other.confirm('Excluir')
  await expect.poll(() => server.rows('workouts').filter((w) => w.deleted_at).length).toBe(1)
  await phone.tab('Ajustes')
  await phone.button('Sincronizar agora').click()
  await phone.tab('Histórico')
  await expect(phone.cards).toHaveCount(0)
})

test('what is logged with no network is sent once it is back', async ({ phone, server }) => {
  await phone.signIn(server)
  await expect.poll(() => server.rows('exercises').length).toBeGreaterThan(0)
  server.offline = true
  await phone.logWorkout('Supino reto com barra', '60', '10')
  await phone.tab('Ajustes')
  // it tries again for a few seconds before saying so
  await expect(phone.page.getByText(/^Sem conexão/)).toBeVisible({ timeout: 20_000 })
  await expect(phone.page.getByText(/^Alterações aguardando envio/)).toBeVisible()
  expect(server.rows('workouts')).toEqual([])
  server.offline = false
  await phone.button('Sincronizar agora').click()
  await expect.poll(() => server.rows('sets')).toMatchObject([{ weight_kg: 60, reps: 10 }])
})

test('a wrong password says so and syncs nothing', async ({ phone, server }) => {
  await phone.tab('Ajustes')
  await phone.page.getByLabel('E-mail').fill(server.email)
  await phone.page.getByLabel('Senha', { exact: true }).fill('errada')
  await phone.button('Entrar').click()
  await expect(phone.page.locator('.account .error')).toBeVisible()
  expect(server.rows('exercises')).toEqual([])
})
