import { expect, test } from './phone'

/** A day this many days ago, as the date fields take it. */
const daysAgo = (n: number) => {
  const d = new Date(Date.now() - n * 86_400_000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

test('routines are grouped in a plan: its next routine on Home, and its summary', async ({ phone }) => {
  const { page } = phone
  await phone.tab('Treino')
  for (const [name, exercise] of [
    ['Treino A', 'Supino reto com barra'],
    ['Treino B', 'Agachamento livre'],
  ]) {
    await phone.button(/Nova rotina/).click()
    await page.getByRole('dialog').getByRole('textbox').first().fill(name)
    await page.getByRole('dialog').getByRole('button', { name: '+ Exercícios' }).click()
    const picker = page.getByRole('dialog', { name: 'Adicionar exercícios' })
    await picker.getByRole('button', { name: exercise, exact: true }).click()
    await picker.getByRole('button', { name: /^Adicionar/ }).last().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Salvar', exact: true }).last().click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }

  await phone.button(/Nova ficha/).click()
  const editor = page.getByRole('dialog', { name: 'Nova ficha' })
  await editor.getByRole('textbox').first().fill('Ficha teste')
  await phone.pickDate(editor, 'Início da ficha', daysAgo(7))
  await editor.getByRole('button', { name: 'Pôr Treino A na ficha' }).click()
  await editor.getByRole('button', { name: 'Pôr Treino B na ficha' }).click()
  await editor.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(editor).toBeHidden()
  await expect(page.locator('.program-group')).toContainText('Ficha teste')
  await expect(page.locator('.program-group .routine-card')).toHaveCount(2)

  // nothing scheduled this week: Home offers the plan's first routine, then the one after it
  await phone.tab('Início')
  await expect(page.getByText('Próxima rotina · Ficha teste')).toBeVisible()
  await expect(phone.button('Iniciar Treino A')).toBeVisible()
  await phone.tab('Histórico')
  await phone.button(/Registrar treino passado/).click()
  const sheet = page.getByRole('dialog', { name: 'Treino passado' })
  // yesterday: a workout today would fill today's card instead
  await phone.pickDate(sheet, 'Dia', daysAgo(1))
  await sheet.getByRole('button', { name: /Treino A/ }).click()
  await sheet.getByLabel('Supino reto com barra, Série 1: kg').fill('40')
  await sheet.getByLabel('Supino reto com barra, Série 1: reps').fill('10')
  await sheet.getByRole('button', { name: 'Concluir treino' }).click()
  await page.getByRole('dialog', { name: 'Treino concluído!' }).getByRole('button', { name: 'Fechar', exact: true }).click()
  await phone.tab('Início')
  await expect(phone.button('Iniciar Treino B')).toBeVisible()

  // its summary: the workout, and each routine's exercises
  await phone.tab('Treino')
  await page.locator('.program-group').getByRole('button', { name: /Resumo da ficha/ }).click()
  const summary = page.getByRole('dialog', { name: 'Resumo da ficha' })
  await expect(summary.locator('.summary-stats')).toContainText('Treinos1')
  await expect(summary).toContainText('Supino reto com barra')
  await expect(summary).toContainText('um treino só no período')
  await expect(summary).toContainText('Agachamento livre')
  await expect(summary).toContainText('não feito no período')
  // calendar weeks back, never before the plan's start: started a week ago, last week and this one
  await summary.getByRole('button', { name: 'Últimas semanas' }).click()
  await expect(summary.locator('.program-weeks output')).toHaveText('2 semanas')
  await expect(summary.getByRole('button', { name: 'Mais semanas' })).toBeDisabled()
  await summary.getByRole('button', { name: 'Menos semanas' }).click()
  await expect(summary.locator('.program-weeks output')).toHaveText('1 semana')
  await expect(summary.getByRole('button', { name: 'Menos semanas' })).toBeDisabled()
  await expect(summary.locator('.summary-stats')).toContainText('Treinos1')
  await expect(summary).toContainText('2 rotinas na ficha')
  await summary.getByRole('button', { name: 'Fechar' }).click()

  // a free workout with one of the plan's exercises counts; the exercise not in it is listed apart
  await phone.startFreeWorkout('Supino reto com barra', 'Supino inclinado com barra')
  await phone.logSet('Supino reto com barra', 1, '42,5', '10')
  await phone.logSet('Supino inclinado com barra', 1, '30', '10')
  await phone.finishWorkout()
  await phone.tab('Treino')
  await page.locator('.program-group').getByRole('button', { name: /Resumo da ficha/ }).click()
  await expect(summary.locator('.summary-stats')).toContainText('Treinos2')
  await expect(summary.locator('section').filter({ hasText: 'Outros exercícios' })).toContainText('Supino inclinado com barra')
  await summary.getByRole('button', { name: 'Fechar' }).click()

  // any period's summary, beside the week's: every workout and exercise in it
  const now = Date.now()
  const ride = { pausedMs: 0, gapM: 0, track: [], updatedAt: now }
  await phone.putRecord('rides', { ...ride, id: 'bike', startedAt: now - 60_000, finishedAt: now, movingMs: 3_900_000, distanceM: 21_000 })
  await phone.putRecord('rides', { ...ride, id: 'run', kind: 'run', startedAt: now - 30_000, finishedAt: now, movingMs: 1_500_000, distanceM: 5000 })
  await page.reload()
  await phone.tab('Início')
  await page.locator('.week-progress').click()
  await expect(page.locator('h1')).toHaveText('Resumos')
  await page.getByRole('button', { name: 'Período', exact: true }).click()
  const period = page.locator('main')
  await expect(period.locator('.summary-stats')).toContainText('Treinos2')
  await expect(period.locator('section').filter({ hasText: 'Exercícios' })).toContainText('Supino inclinado com barra')
  await phone.pickDate(period, 'De', daysAgo(0))
  await expect(period.locator('.summary-stats')).toContainText('Treinos1')
  // the end is never before the start: those days cannot be picked
  await period.getByRole('button', { name: /^Até: / }).click()
  await expect(page.locator(`.day-picker [data-day="${daysAgo(0)}"]`)).toBeEnabled()
  if (daysAgo(1).slice(0, 7) === daysAgo(0).slice(0, 7)) await expect(page.locator(`.day-picker [data-day="${daysAgo(1)}"]`)).toBeDisabled()
  await page.locator('.day-picker').getByRole('button', { name: 'Hoje' }).click()

  // the cardio done, rides and runs apart; the dates in the app's language
  await phone.pickDate(period, 'De', daysAgo(0))
  await phone.pickDate(period, 'Até', daysAgo(0))
  const cardio = period.locator('section').filter({ hasText: 'Cárdio' })
  await expect(cardio.getByRole('listitem')).toHaveText([/1 pedalada21 km1 h 5 min · 19,4 km\/h/, /1 corrida5 km25 min · 5:00 min\/km/])
  await expect(period.locator('.date-input').first()).toHaveText(new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date()))
})

test('a whole plan is imported from the AI table: its routines, then the plan to save', async ({ phone }) => {
  const { page } = phone
  await phone.tab('Treino')
  await page.locator('.routine-action').filter({ hasText: 'Importar' }).click()
  const sheet = page.getByRole('dialog', { name: 'Importar treino' })
  await sheet
    .getByLabel('Cole aqui a tabela que a IA respondeu')
    .fill(['ficha;rotina;exercicio;series;repeticoes', 'Hipertrofia;Treino A;Supino reto com barra;3;10', 'Hipertrofia;Treino B;Agachamento livre;3;8'].join('\n'))
  await sheet.getByRole('button', { name: 'Ler tabela' }).click()
  await page.getByRole('button', { name: 'Criar e ir para a próxima' }).click()
  await page.getByRole('button', { name: 'Criar rotina' }).click()
  // no question: the plan the table named, with its routines in order, to check and save
  const editor = page.getByRole('dialog', { name: 'Nova ficha' })
  await expect(editor.getByRole('textbox').first()).toHaveValue('Hipertrofia')
  await expect(editor.locator('.program-routines li')).toHaveCount(2)
  await editor.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(editor).toBeHidden()
  await expect(page.locator('.program-group')).toContainText('Hipertrofia')
  await expect(page.locator('.program-group .routine-card h2 > .link-button')).toHaveText([/Treino A/, /Treino B/])
})

test('routines are dragged into a plan, reordered in it and out of it, in the Workout tab', async ({ phone }) => {
  const { page } = phone
  await phone.tab('Treino')
  for (const name of ['Treino A', 'Treino B', 'Treino C']) {
    await phone.button(/Nova rotina/).click()
    await page.getByRole('dialog').getByRole('textbox').first().fill(name)
    await page.getByRole('dialog').getByRole('button', { name: '+ Exercícios' }).click()
    const picker = page.getByRole('dialog', { name: 'Adicionar exercícios' })
    await picker.getByRole('button', { name: 'Supino reto com barra', exact: true }).click()
    await picker.getByRole('button', { name: /^Adicionar/ }).last().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Salvar', exact: true }).last().click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await phone.button(/Nova ficha/).click()
  const editor = page.getByRole('dialog', { name: 'Nova ficha' })
  await editor.getByRole('textbox').first().fill('Ficha teste')
  await editor.getByRole('button', { name: 'Pôr Treino A na ficha' }).click()
  await editor.getByRole('button', { name: 'Pôr Treino B na ficha' }).click()
  await editor.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(editor).toBeHidden()
  const inPlan = page.locator('.program-group .routine-card h2 > .link-button')
  const outside = page.locator('.free-routines .routine-card h2 > .link-button')
  await expect(inPlan).toHaveText([/Treino A/, /Treino B/])
  await expect(outside).toHaveText([/Treino C/])

  const handle = (name: string) => page.getByRole('button', { name: new RegExp(`^Mover ${name}`) })
  const dragTo = async (name: string, target: import('@playwright/test').Locator) => {
    await handle(name).hover()
    const from = (await handle(name).boundingBox())!
    const to = (await target.boundingBox())!
    await page.mouse.down()
    await page.mouse.move(from.x + from.width / 2, to.y + to.height / 2, { steps: 12 })
    await page.mouse.up()
  }

  // in the plan, B before A (its handle and the arrow keys)
  await handle('Treino B').press('ArrowUp')
  await expect(inPlan).toHaveText([/Treino B/, /Treino A/])
  // C dragged into the plan, over its first routine: it goes first
  await dragTo('Treino C', page.locator('.program-group .routine-card').first())
  await expect(inPlan).toHaveText([/Treino C/, /Treino B/, /Treino A/])
  await expect(page.getByText('Arraste uma rotina para cá para tirá-la da ficha.')).toBeVisible()
  // and A dragged out of it
  await dragTo('Treino A', page.locator('.free-routines'))
  await expect(inPlan).toHaveText([/Treino C/, /Treino B/])
  await expect(outside).toHaveText([/Treino A/])
})

test('someone already using the app gets the cat’s tour of what is new, once', async ({ newPhone }) => {
  const phone = await newPhone({ news: true })
  const { page } = phone
  const news = page.getByRole('dialog', { name: 'Novidades do Pump' })
  await expect(news).toContainText('Tem novidade no Pump')
  await news.getByRole('button', { name: 'Próximo' }).click()
  await expect(news).toContainText('Fichas')
  // it went to the Workout tab, where plans are
  await expect(page.locator('h1')).toHaveText('Treino')
  await news.getByRole('button', { name: 'Próximo' }).click()
  await expect(news).toContainText('ficha inteira')
  await news.getByRole('button', { name: 'Próximo' }).click()
  await expect(news).toContainText('treino passado')
  await news.getByRole('button', { name: 'Próximo' }).click()
  await expect(news).toContainText('duplicar uma rotina')
  await news.getByRole('button', { name: 'Próximo' }).click()
  await expect(news).toContainText('qualquer período')
  await news.getByRole('button', { name: 'Próximo' }).click()
  await expect(news).toContainText('fora das rotinas')
  await news.getByRole('button', { name: 'Próximo' }).click()
  await expect(news).toContainText('não comparam mais')
  await news.getByRole('button', { name: 'Bora' }).click()
  await expect(news).toBeHidden()
  await page.reload()
  await expect(page.locator('.tab-bar')).toBeVisible()
  await page.waitForTimeout(1000)
  await expect(news).toHaveCount(0)
})
