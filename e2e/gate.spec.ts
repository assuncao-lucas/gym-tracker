import { expect, test } from './phone.ts'
import type { Phone } from './phone.ts'

const DAY = 24 * 60 * 60 * 1000

/** The sheet that asks for an account, opened by starting something; it closes with Escape. */
async function expectGate(phone: Phone): Promise<void> {
  const sheet = phone.page.getByRole('dialog', { name: 'Crie sua conta para continuar' })
  await expect(sheet).toBeVisible()
  await expect(sheet).toContainText('Sem conta, o Pump permite um treino.')
}

function nudge(phone: Phone) {
  return phone.page.locator('.account-nudge')
}

test('without an account: one workout, then starting another asks for an account', async ({ newPhone, server }) => {
  const phone = await newPhone({ gate: true })
  const { page } = phone
  // a new phone is not asked anything before its first workout
  await expect(nudge(phone)).toHaveCount(0)
  // the cat in the title bar is the way to the account, any time
  await phone.page.locator('.account-button').getByText('Entrar').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Ajustes' })).toBeVisible()
  await expect(page.getByLabel('E-mail')).toBeVisible()
  await phone.tab('Início')
  await phone.logWorkout('Supino reto com barra', '60', '10')

  await phone.tab('Início')
  await expect(nudge(phone)).toContainText('Crie sua conta para continuar treinando.')

  await phone.tab('Treino')
  await phone.button(/Treino livre/).click()
  await expectGate(phone)
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await phone.records('workouts')).filter((w) => !w.finishedAt)).toHaveLength(0)

  // a ride or a run counts as a workout too
  await phone.tab('Cárdio')
  await phone.button('Iniciar').click()
  await expectGate(phone)
  await page.keyboard.press('Escape')
  await expect.poll(() => phone.records('rides')).toHaveLength(0)

  // what was done stays there to see
  await phone.tab('Histórico')
  await expect(phone.cards).toHaveCount(1)

  // "Criar conta" opens the sign-up form; "Já tenho conta" the sign-in one
  await phone.tab('Treino')
  await phone.button(/Treino livre/).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Criar conta' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Ajustes' })).toBeVisible()
  await expect(page.getByLabel('Repita a senha')).toBeVisible()
  await phone.tab('Início')
  await nudge(phone).getByRole('button', { name: 'Já tenho conta' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Ajustes' })).toBeVisible()
  await expect(page.getByLabel('Repita a senha')).toHaveCount(0)

  await phone.signIn(server)
  await phone.tab('Início')
  await expect(nudge(phone)).toHaveCount(0)
  await phone.tab('Treino')
  await phone.button(/Treino livre/).click()
  await expect(phone.button('+ Adicionar exercício(s)')).toBeVisible()
})

test('whoever already used Pump without an account may train once more', async ({ newPhone }) => {
  const phone = await newPhone({ gate: true })
  const before = Date.now() - 2 * DAY
  await phone.putRecord('workouts', { id: 'before', startedAt: before, finishedAt: before + 3_600_000, updatedAt: before })
  await phone.page.reload()

  await expect(nudge(phone)).toContainText('Crie sua conta: sem ela, você pode fazer só mais um treino.')
  await phone.logWorkout('Supino reto com barra', '60', '10')
  await phone.tab('Início')
  await expect(nudge(phone)).toContainText('Crie sua conta para continuar treinando.')
  // the start screen's own way in asks too
  await phone.button('ou faça um treino livre →').click()
  await expectGate(phone)
})

test('a sign-up waiting for approval keeps the app working; a rejected one does not', async ({ newPhone, server }) => {
  const phone = await newPhone({ gate: true })
  const { page } = phone
  await phone.logWorkout('Supino reto com barra', '60', '10')

  const signIn = async () => {
    await phone.tab('Ajustes')
    await page.getByLabel('E-mail').fill(server.email)
    await page.getByLabel('Senha', { exact: true }).fill(server.password)
    await phone.button('Entrar').click()
  }

  server.status = 'pending'
  await signIn()
  await expect(page.getByText(/^Cadastro em análise/)).toBeVisible()
  await phone.tab('Início')
  await expect(nudge(phone)).toHaveCount(0)
  await phone.tab('Treino')
  await phone.button(/Treino livre/).click()
  await expect(phone.button('+ Adicionar exercício(s)')).toBeVisible()
  await phone.button('Descartar treino').first().click()
  await phone.confirm('Descartar')

  server.status = 'rejected'
  await signIn()
  await expect(page.getByText('Este cadastro não foi aprovado.')).toBeVisible()
  await phone.tab('Início')
  await expect(nudge(phone)).toContainText('Crie sua conta para continuar treinando.')
})
