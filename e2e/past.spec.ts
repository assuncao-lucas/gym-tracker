import { expect, test } from './phone'

/** A day this many days ago, as the date field takes it. */
const daysAgo = (n: number) => {
  const d = new Date(Date.now() - n * 86_400_000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

test('a past workout is logged while another is under way, its records only in its summary', async ({ phone }) => {
  const { page } = phone
  const bench = 'Supino reto com barra'
  // a workout under way, which logging a past one leaves as it is
  await phone.startFreeWorkout('Agachamento livre')

  const logPast = async (date: string, kg: string, reps: string) => {
    await phone.tab('Histórico')
    await phone.button(/Registrar treino passado/).click()
    const sheet = page.getByRole('dialog', { name: 'Treino passado' })
    await phone.pickDate(sheet, 'Dia', date)
    await sheet.getByLabel('Início').fill('08:00')
    await sheet.getByRole('button', { name: /Treino livre/ }).click()
    const picker = page.getByRole('dialog', { name: 'Adicionar exercícios' })
    await picker.getByRole('button', { name: bench, exact: true }).click()
    await picker.getByRole('button', { name: /^Adicionar/ }).last().click()
    // no ticks and no record tags while it is filled in
    await sheet.getByLabel(`${bench}, Série 1: kg`).fill(kg)
    await sheet.getByLabel(`${bench}, Série 1: reps`).fill(reps)
    await expect(sheet.getByRole('button', { name: /Feita/ })).toHaveCount(0)
    await sheet.getByRole('button', { name: 'Concluir treino' }).click()
    return page.getByRole('dialog', { name: 'Treino concluído!' })
  }

  let summary = await logPast(daysAgo(20), '30', '10')
  await expect(summary).toContainText('primeira vez')
  await summary.getByRole('button', { name: 'Fechar', exact: true }).click()

  summary = await logPast(daysAgo(10), '35', '10')
  await expect(summary).toContainText('30×10 → 35×10')
  await expect(summary).toContainText('recorde de 10RM')
  await summary.getByRole('button', { name: 'Fechar', exact: true }).click()

  // never in the future: no day after today to pick, nor a time later today
  await phone.button(/Registrar treino passado/).click()
  const sheet = page.getByRole('dialog', { name: 'Treino passado' })
  await phone.pickDate(sheet, 'Dia', daysAgo(0))
  await sheet.getByRole('button', { name: /^Dia: / }).click()
  const days = page.locator('.day-picker')
  await expect(days.getByRole('button', { name: 'Próximo mês' })).toBeDisabled()
  await days.getByRole('button', { name: 'Hoje' }).click()
  await sheet.getByLabel('Início').fill('23:59')
  await sheet.getByRole('button', { name: /Treino livre/ }).click()
  const picker = page.getByRole('dialog', { name: 'Adicionar exercícios' })
  await picker.getByRole('button', { name: bench, exact: true }).click()
  await picker.getByRole('button', { name: /^Adicionar/ }).last().click()
  await sheet.getByLabel(`${bench}, Série 1: reps`).fill('8')
  await sheet.getByRole('button', { name: 'Concluir treino' }).click()
  await expect(page.locator('.dialog')).toContainText('não pode começar no futuro')
  await page.locator('.dialog').getByRole('button').first().click()
  await sheet.getByRole('button', { name: 'Descartar', exact: true }).click()
  await phone.confirm('Descartar')
  await expect(sheet).toBeHidden()

  // the workout under way is still there
  await phone.tab('Treino')
  await expect(phone.exercise('Agachamento livre')).toBeVisible()
})

test('in a past workout, exercises move, join in a superset and swap, and are saved so', async ({ phone }) => {
  const { page } = phone
  const flat = 'Supino reto com barra'
  const squat = 'Agachamento livre'
  const incline = 'Supino inclinado com barra'
  await phone.tab('Histórico')
  await phone.button(/Registrar treino passado/).click()
  const sheet = page.getByRole('dialog', { name: 'Treino passado' })
  await phone.pickDate(sheet, 'Dia', daysAgo(3))
  await sheet.getByRole('button', { name: /Treino livre/ }).click()
  const picker = page.getByRole('dialog', { name: 'Adicionar exercícios' })
  for (const name of [flat, squat]) await picker.getByRole('button', { name, exact: true }).click()
  await picker.getByRole('button', { name: /^Adicionar/ }).last().click()
  await sheet.getByLabel(`${flat}, Série 1: reps`).fill('10')
  await sheet.getByLabel(`${squat}, Série 1: reps`).fill('8')

  // the squat first (its handle, with the arrow keys)
  await sheet.getByRole('button', { name: `Mover ${squat}: arraste para cima ou para baixo` }).press('ArrowUp')
  await expect(sheet.locator('.past-member h3')).toHaveText([squat, flat])
  // joined in a superset, then the bench swapped for the incline one (its sets kept)
  await sheet.getByRole('button', { name: 'Acoplar em supersérie' }).click()
  await expect(sheet.getByRole('button', { name: 'Separar supersérie' })).toBeVisible()
  await sheet.getByRole('button', { name: `Trocar: ${flat}` }).click()
  const swap = page.getByRole('dialog', { name: 'Trocar exercício' })
  await swap.getByRole('searchbox').fill('inclinado com barra')
  await swap.getByRole('button', { name: incline, exact: true }).click()
  await expect(sheet.locator('.past-member h3')).toHaveText([squat, incline])
  await expect(sheet.getByLabel(`${incline}, Série 1: reps`)).toHaveValue('10')

  await sheet.getByRole('button', { name: 'Concluir treino' }).click()
  await expect(page.getByRole('dialog', { name: 'Treino concluído!' })).toBeVisible()
  const keys = new Map((await phone.records('exercises')).map((e) => [e.id, e.builtinKey]))
  const wes = (await phone.records('workoutExercises')).sort((a, b) => (a.order as number) - (b.order as number))
  expect(wes.map((we) => keys.get(we.exerciseId as string))).toEqual(['squat', 'inclineBenchPress'])
  expect(wes[0].supersetId).toBeDefined()
  expect(wes[1].supersetId).toBe(wes[0].supersetId)
})
