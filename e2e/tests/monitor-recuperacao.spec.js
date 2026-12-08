import { expect, test } from '@playwright/test'

test('Gov.pi falha e volta a responder', async ({ page }) => {
  const falha = {
    checkedAt: '2026-12-06T14:40:00.000Z',
    status: 'offline',
    httpStatus: 503,
    responseTimeMs: 120,
  }

  const recuperacao = {
    checkedAt: '2026-12-06T14:55:00.000Z',
    status: 'online',
    httpStatus: 200,
    responseTimeMs: 62,
  }

  let recuperado = false

  // Mantém os horários da demo dentro da janela de validade do painel.
  await page.clock.install({ time: new Date('2026-12-06T15:00:00.000Z') })

  await page.route('**/api/services', route => route.fulfill({
    json: [{
      id: 'govpi',
      name: 'Portal de Serviços Gov.pi',
      category: 'Serviços gerais',
      description: 'Encontre e solicite serviços digitais do Governo do Piauí.',
      url: 'https://pidigital.pi.gov.br/',
      ...(recuperado ? recuperacao : falha),
    }],
  }))

  await page.route('**/api/services/govpi/history', route => route.fulfill({
    json: {
      id: 'govpi',
      checagens: recuperado ? [recuperacao, falha] : [falha],
    },
  }))

  await page.goto('/')

  const cartao = page.getByRole('article').filter({
    has: page.getByRole('heading', { name: 'Portal de Serviços Gov.pi' }),
  })
  const modal = page.getByRole('dialog', { name: 'Checagens recentes Portal de Serviços Gov.pi' })

  await test.step('Mostrar a falha com HTTP 503', async () => {
    await expect(cartao.getByText('Página: Indisponível', { exact: true })).toBeVisible()
    await cartao.getByRole('button', { name: 'Checagens recentes' }).click()
    await expect(modal.getByRole('cell', { name: 'HTTP 503' })).toBeVisible()
  })

  recuperado = true
  await test.step('Aguardar a atualização automática sem recarregar', async () => {
    await modal.getByRole('button', { name: 'Fechar' }).click()
    await page.clock.runFor(60_000)
    await expect(cartao.getByText('Página: Disponível', { exact: true })).toBeVisible()
  })

  await test.step('Mostrar a recuperação e preservar a falha no histórico', async () => {
    await expect(cartao.getByText('Página: Disponível', { exact: true })).toBeVisible()
    await cartao.getByRole('button', { name: 'Checagens recentes' }).click()

    const registros = modal.locator('tbody').getByRole('row')
    await expect(registros).toHaveCount(2)
    await expect(registros.nth(0)).toHaveText(/Disponível.*HTTP 200/)
    await expect(registros.nth(1)).toHaveText(/Indisponível.*HTTP 503/)
  })
})
