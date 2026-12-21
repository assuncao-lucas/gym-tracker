import { expect, test } from './phone.ts'

test('an app left open overnight shows the new day', async ({ phone }) => {
  const { page } = phone
  await phone.putRecord('routines', { id: 'a', name: 'Treino A', exerciseIds: [], weekdays: [1], createdAt: 1, updatedAt: 1 })
  // a Sunday, two minutes before midnight in São Paulo
  await page.clock.install({ time: new Date('2026-12-20T23:58:00-03:00') })
  await page.reload()
  const card = page.getByRole('region', { name: 'Hoje' })
  await expect(card).toContainText('Hoje, domingo')
  await expect(card).toContainText('Dia de descanso')

  await page.clock.fastForward('03:00')
  await expect(card).toContainText('Hoje, segunda-feira')
  await expect(card.getByRole('button', { name: 'Iniciar Treino A' })).toBeVisible()
})
