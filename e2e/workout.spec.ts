import { expect, test } from './phone.ts'

test('logs a workout, finishes it and finds it in History', async ({ phone }) => {
  const { page } = phone
  await phone.startFreeWorkout('Supino reto com barra', 'Agachamento livre')
  await phone.addSet('Supino reto com barra', 2)
  await phone.logSet('Supino reto com barra', 1, '62,5', '8')
  await phone.logSet('Supino reto com barra', 2, '65', '6')
  await phone.logSet('Agachamento livre', 1, '100', '5')
  await phone.finishWorkout()

  await expect(phone.cards).toHaveCount(1)
  await expect(phone.cards).toContainText('Exercícios: 2')
  await expect(phone.cards).toContainText('Séries: 3')
  await phone.cards.first().locator('.history-open').click()
  const details = page.getByRole('dialog')
  await expect(details).toContainText('Supino reto com barra')
  await expect(details).toContainText(/62,5\skg × 8/)
})

test('a workout under way survives closing the app, numbers typed included', async ({ phone }) => {
  const { page } = phone
  await phone.startFreeWorkout('Supino reto com barra')
  await phone.addSet('Supino reto com barra', 2)
  await phone.logSet('Supino reto com barra', 1, '60', '10')
  await page.getByLabel('Série 2: kg').fill('70')
  await page.getByLabel('Série 2: reps').fill('7')
  // saved as it is typed, without leaving the field
  await expect.poll(async () => (await phone.records('sets')).some((s) => s.weightKg === 70 && s.reps === 7)).toBe(true)
  await page.reload()

  // straight back to it
  await expect(page.getByRole('heading', { level: 1, name: 'Treino' })).toBeVisible()
  await expect(page.getByLabel('Série 1: kg')).toHaveValue('60')
  await expect(page.getByLabel('Série 2: kg')).toHaveValue('70')
  await expect(page.getByLabel('Série 2: reps')).toHaveValue('7')
})

test('the next workout starts from the last one, and beating it is a record', async ({ phone }) => {
  const { page } = phone
  await phone.logWorkout('Supino reto com barra', '60', '10')
  await phone.startFreeWorkout('Supino reto com barra')
  await expect(page.getByLabel('Série 1: kg')).toHaveValue('60')
  await expect(page.getByLabel('Série 1: reps')).toHaveValue('10')
  await phone.logSet('Supino reto com barra', 1, '70', '10')
  await phone.finishWorkout()
  await expect(phone.cards).toHaveCount(2)
  await expect(page.locator('.calendar-day .calendar-star')).toHaveCount(1)
})

test('finishing right after the last ✓ does not say that nothing was logged', async ({ phone }) => {
  await phone.startFreeWorkout('Supino reto com barra')
  await phone.logSet('Supino reto com barra', 1, '60', '10')
  // with no wait for the ✓ to be saved, wherever the button is by then
  await phone.button('Concluir treino').dispatchEvent('click')
  await expect(phone.page.locator('.dialog')).toContainText('Encerrar o treino agora?')
})

test('edits a finished workout; Cancel changes nothing', async ({ phone }) => {
  const { page } = phone
  await phone.logWorkout('Supino reto com barra', '60', '10')
  const sheet = page.getByRole('dialog', { name: 'Editar treino' })

  await phone.cards.first().locator('.history-open').click()
  await phone.button('Editar treino').click()
  await sheet.getByLabel('Série 1: kg').fill('999')
  await sheet.getByLabel('Série 1: kg').blur()
  await sheet.getByRole('button', { name: 'Cancelar' }).click()
  await phone.confirm('Descartar')
  await expect(phone.cards).toContainText(/600\skg/)

  await phone.cards.first().locator('.history-open').click()
  await phone.button('Editar treino').click()
  await sheet.getByLabel('Série 1: kg').fill('80')
  await sheet.getByLabel('Série 1: kg').blur()
  await sheet.getByRole('button', { name: 'Salvar' }).click()
  await expect(sheet).toBeHidden()
  await expect(phone.cards).toContainText(/800\skg/)
})

test('a routine is created, started and logged', async ({ phone }) => {
  const { page } = phone
  await phone.tab('Treino')
  await phone.button(/Nova rotina/).click()
  await page.getByRole('dialog').getByRole('textbox').first().fill('Treino A')
  await page.getByRole('dialog').getByRole('button', { name: '+ Exercícios' }).click()
  const picker = page.getByRole('dialog', { name: 'Adicionar exercícios' })
  await picker.getByRole('button', { name: 'Supino reto com barra', exact: true }).click()
  await picker.getByRole('button', { name: /^Adicionar/ }).last().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar', exact: true }).last().click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('Treino A').first()).toBeVisible()
  // from Home, "Iniciar treino" opens the tab at its top
  await phone.tab('Início')
  await phone.button('Iniciar treino').click()
  await expect(page.getByText('Treino A').first()).toBeVisible()
  await page.waitForTimeout(300) // a scroll would come a moment later
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await phone.button(/^Iniciar/).first().click()
  await phone.button('Abrir Supino reto com barra').click()
  await phone.logSet('Supino reto com barra', 1, '50', '12')
  await phone.finishWorkout()
  await expect(phone.cards).toContainText(/Séries: 1 · Volume: 600\skg/)
})

test('a routine is cloned into a new one, saved only on Save', async ({ phone }) => {
  const { page } = phone
  await phone.tab('Treino')
  await phone.button(/Nova rotina/).click()
  await page.getByRole('dialog').getByRole('textbox').first().fill('Treino A')
  await page.getByRole('dialog').getByRole('button', { name: '+ Exercícios' }).click()
  const picker = page.getByRole('dialog', { name: 'Adicionar exercícios' })
  await picker.getByRole('button', { name: 'Supino reto com barra', exact: true }).click()
  await picker.getByRole('button', { name: /^Adicionar/ }).last().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar', exact: true }).last().click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByText('Treino A').first().click()
  await phone.button('Clonar rotina').click()
  const editor = page.getByRole('dialog', { name: 'Clonar rotina' })
  await expect(editor.getByRole('textbox').first()).toHaveValue('Treino A (cópia)')
  await expect(editor.getByText('Supino reto com barra')).toBeVisible()
  await editor.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('Treino A (cópia)')).toBeVisible()
  await expect(page.getByText(/^Treino A(?! \(cópia\))/).first()).toBeVisible()
})

test('routines are put in another order by their handle, and keep it', async ({ phone }) => {
  const { page } = phone
  await phone.tab('Treino')
  for (const name of ['Treino A', 'Treino B']) {
    await phone.button(/Nova rotina/).click()
    await page.getByRole('dialog').getByRole('textbox').first().fill(name)
    await page.getByRole('dialog').getByRole('button', { name: '+ Exercícios' }).click()
    const picker = page.getByRole('dialog', { name: 'Adicionar exercícios' })
    await picker.getByRole('button', { name: 'Supino reto com barra', exact: true }).click()
    await picker.getByRole('button', { name: /^Adicionar/ }).last().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Salvar', exact: true }).last().click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  const names = page.locator('.routine-list .routine-card h2 .link-button')
  await expect(names).toHaveText([/Treino A/, /Treino B/])
  await page.getByRole('button', { name: /^Mover Treino A/ }).press('ArrowDown')
  await expect(names).toHaveText([/Treino B/, /Treino A/])
  await page.reload()
  await phone.tab('Treino')
  await expect(names).toHaveText([/Treino B/, /Treino A/])
})
