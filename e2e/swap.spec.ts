import { expect, test, type Phone } from './phone.ts'

const FLAT = 'Supino reto com barra'
const INCLINE = 'Supino inclinado com barra'

/** Swaps an exercise of the workout under way for another, answering the question there is when sets are done. */
async function swap(phone: Phone, from: string, to: string, choice?: 'Corrigir tudo' | 'Só o que falta') {
  await phone.exercise(from).getByRole('button', { name: /Trocar/ }).first().click()
  const sheet = phone.page.getByRole('dialog', { name: 'Trocar exercício' })
  await sheet.getByRole('searchbox').fill('inclinado com barra')
  await sheet.getByRole('button', { name: to, exact: true }).click()
  await phone.confirm(choice ?? 'Trocar')
  await expect(phone.exercise(to)).toBeVisible()
}

/** The sets ticked off, by the exercise each was saved under (built-in key and load × reps). */
async function savedSets(phone: Phone) {
  const keys = new Map((await phone.records('exercises')).map((e) => [e.id, e.builtinKey]))
  return (await phone.records('sets')).filter((s) => !s.pending && !s.deletedAt).map((s) => `${keys.get(s.exerciseId as string)} ${s.weightKg}×${s.reps}`).sort()
}

test('swapped before any set: the workout and History have the new exercise only', async ({ phone }) => {
  await phone.startFreeWorkout(FLAT)
  await swap(phone, FLAT, INCLINE)
  await phone.logSet(INCLINE, 1, '40', '10')
  await phone.finishWorkout()
  await phone.cards.first().locator('.history-open').click()
  const details = phone.page.getByRole('dialog')
  await expect(details).toContainText(INCLINE)
  await expect(details).not.toContainText(FLAT)
  expect(await savedSets(phone)).toEqual(['inclineBenchPress 40×10'])
})

test('swapped halfway, "only what is left": the sets done stay with the old one, the rest go to the new one', async ({ phone }) => {
  await phone.startFreeWorkout(FLAT)
  await phone.addSet(FLAT, 2)
  await phone.logSet(FLAT, 1, '60', '10')
  await swap(phone, FLAT, INCLINE, 'Só o que falta')
  await phone.logSet(INCLINE, 1, '40', '10')
  await phone.finishWorkout()
  await phone.cards.first().locator('.history-open').click()
  const details = phone.page.getByRole('dialog')
  await expect(details).toContainText(FLAT)
  await expect(details).toContainText(INCLINE)
  expect(await savedSets(phone)).toEqual(['benchPress 60×10', 'inclineBenchPress 40×10'])
})

test('swapped halfway, "fix all": every set goes to the new exercise, as logged', async ({ phone }) => {
  await phone.startFreeWorkout(FLAT)
  await phone.addSet(FLAT, 2)
  await phone.logSet(FLAT, 1, '60', '10')
  await swap(phone, FLAT, INCLINE, 'Corrigir tudo')
  await phone.logSet(INCLINE, 2, '40', '8')
  await phone.finishWorkout()
  await phone.cards.first().locator('.history-open').click()
  const details = phone.page.getByRole('dialog')
  await expect(details).toContainText(INCLINE)
  await expect(details).not.toContainText(FLAT)
  expect(await savedSets(phone)).toEqual(['inclineBenchPress 40×8', 'inclineBenchPress 60×10'])
})
