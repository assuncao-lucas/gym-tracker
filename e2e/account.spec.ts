import { expect, test } from './phone.ts'

test('changes the password: the current one is asked first, and the other devices are signed out', async ({ phone, server }) => {
  const { page } = phone
  const old = server.password
  await phone.signIn(server)
  await phone.button('Mudar senha').click()
  const sheet = page.getByRole('dialog', { name: 'Mudar senha' })
  const save = sheet.getByRole('button', { name: 'Salvar' })
  await sheet.getByLabel('Senha atual').fill('Errada-123!')
  await sheet.getByLabel('Nova senha').fill('Nova-senha-456!')
  // not until it is typed twice and meets the rules
  await expect(save).toBeDisabled()
  await sheet.getByLabel('Repita a senha').fill('Nova-senha-456!')
  await save.click()
  await expect(sheet.getByRole('alert')).toHaveText('A senha atual está incorreta.')
  expect(server.password).toBe(old)

  await sheet.getByLabel('Senha atual').fill(old)
  await save.click()
  await expect(page.locator('.dialog')).toContainText('Senha alterada.')
  await phone.confirm('OK')
  expect(server.password).toBe('Nova-senha-456!')
  expect(server.signOuts).toContain('others')
  // still signed in here
  await expect(page.getByText(server.email)).toBeVisible()
})

test('switching between sign-up and sign-in keeps the form in sight', async ({ phone }) => {
  const { page } = phone
  await phone.tab('Ajustes')
  const email = page.getByLabel('E-mail')
  await email.scrollIntoViewIfNeeded()
  await phone.button('Ainda não tem conta? Criar uma').click()
  await expect(page.getByLabel('Repita a senha')).toBeVisible()
  // down to the bottom of the longer form, as one does to reach the link
  await phone.button('Já tem conta? Entrar').scrollIntoViewIfNeeded()
  await phone.button('Já tem conta? Entrar').click()
  await expect(page.getByLabel('Repita a senha')).toHaveCount(0)
  await expect(email).toBeInViewport()
  // and not under the title bar
  const header = await page.locator('.app-header').boundingBox()
  const field = await email.boundingBox()
  expect(field!.y).toBeGreaterThanOrEqual(header!.y + header!.height)
})
