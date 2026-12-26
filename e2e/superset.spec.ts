import { expect, test } from './phone.ts'

const A = 'Supino reto com barra'
const B = 'Supino inclinado com barra'

test('a superset: names over the round under way, rounds ticked as one, swap and separate from its foot', async ({ phone }) => {
  const { page } = phone
  await phone.startFreeWorkout(A, B)
  await phone.addSet(A, 2)
  await phone.addSet(B, 2)
  await phone.button('Acoplar em supersérie').first().click()
  const card = page.locator('.superset-card')
  await expect(card).toBeVisible()
  const rounds = card.locator('tbody.round')
  await expect(rounds.nth(0).locator('.member-caption')).toHaveText([`A · ${A}`, `B · ${B}`])
  await expect(rounds.nth(1).locator('.member-caption')).toHaveCount(0)

  await card.getByLabel(`Rodada 1 · ${A}: kg`).fill('60')
  await card.getByLabel(`Rodada 1 · ${A}: reps`).fill('10')
  await card.getByLabel(`Rodada 1 · ${B}: kg`).fill('40')
  await card.getByLabel(`Rodada 1 · ${B}: reps`).fill('12')
  await expect.poll(() => phone.records('sets')).toContainEqual(expect.objectContaining({ weightKg: 40, reps: 12 }))
  await page.waitForTimeout(150)
  await card.getByRole('button', { name: 'Rodada 1: Feita' }).click()
  // the names go down to the next round
  await expect(rounds.nth(1).locator('.member-caption')).toHaveText([`A · ${A}`, `B · ${B}`])
  await expect(rounds.nth(0).locator('.member-caption')).toHaveCount(0)

  // Swap asks which exercise, then opens the list for it
  await card.getByRole('button', { name: 'Trocar', exact: true }).click()
  await phone.confirm(`B · ${B}`)
  const sheet = page.getByRole('dialog', { name: 'Trocar exercício' })
  await expect(sheet).toContainText(B)
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()

  // two exercises: Separate needs no question
  await card.getByRole('button', { name: 'Separar supersérie' }).click()
  await expect(page.locator('.superset-card')).toHaveCount(0)
  await expect(phone.exercise(A)).toBeVisible()
  await expect(phone.exercise(B)).toBeVisible()
})
