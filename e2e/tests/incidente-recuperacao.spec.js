import { expect, test } from '@playwright/test'
import { agruparIncidentes } from '../../backend/incidentes.mjs'

test('encerra o incidente após recuperação sem recarregar o painel', async ({ page }) => {
  const falhas = [1, 2, 3, 4].map(minuto => ({
    checkedAt: `2026-12-06T15:0${minuto}:00.000Z`,
    status: 'offline',
    httpStatus: null,
    erroChecagem: 'CERT_HAS_EXPIRED',
    responseTimeMs: 17,
  }))

  const recuperacao = {
    checkedAt: '2026-12-06T15:10:00.000Z',
    status: 'online',
    httpStatus: 200,
    erroChecagem: null,
    responseTimeMs: 62,
  }

  const servico = {
    id: 'portal-servidor',
    name: 'Portal do Servidor',
    category: 'Servidor',
    url: 'https://portaldoservidor.pi.gov.br/',
  }

  let recuperado = false

  await page.clock.install({ time: new Date('2026-12-06T15:09:00.000Z') })

  await page.route('**/api/services', route => route.fulfill({
    json: [{ ...servico, ...(recuperado ? recuperacao : falhas.at(-1)) }],
  }))

  await page.route('**/api/services/portal-servidor/history', route => {
    const checagens = recuperado
      ? [recuperacao, ...[...falhas].reverse()]
      : [...falhas].reverse()

    return route.fulfill({
      json: {
        checagens,
        incidentes: agruparIncidentes(checagens),
      },
    })
  })

  await page.route('**/api/github-actions', route => route.fulfill({
    json: { disponivel: false, motivo: 'Diagnóstico simulado no teste.' },
  }))

  await page.goto('/')

  const cartao = page.getByRole('article').filter({
    has: page.getByRole('heading', { name: 'Portal do Servidor', exact: true }),
  })
  const detalhes = cartao.getByRole('button', { name: 'Checagens recentes' })
  const modal = page.getByRole('dialog', { name: 'Checagens recentes Portal do Servidor' })

  await test.step('Mostra um incidente aberto com quatro falhas', async () => {
    await expect(cartao.getByText('Página: Certificado TLS expirado', { exact: true })).toBeVisible()
    await detalhes.click()
    await expect(modal.getByText('Incidente aberto', { exact: true })).toBeVisible()
    await expect(modal.getByText(/4 falhas consecutivas/)).toBeVisible()
    await expect(modal.getByText(/Recuperação observada:/)).toHaveCount(0)
  })

  await test.step('Mostra a recuperação sem recarregar a página', async () => {
    await modal.getByRole('button', { name: 'Fechar' }).click()
    recuperado = true
    await page.clock.runFor(60_000)

    await expect(cartao.getByText('Página: Disponível', { exact: true })).toBeVisible()
    await detalhes.click()

    await expect(modal.getByText('Incidente recuperado', { exact: true })).toBeVisible()
    await expect(modal.getByText(/4 falhas consecutivas/)).toBeVisible()
    await expect(modal.getByText(/Recuperação observada:/)).toContainText('12:10:00')
    const horarioRecuperacao = modal
      .getByRole('paragraph')
      .filter({ hasText: 'Recuperação observada:' })
      .locator('time')

    await expect(horarioRecuperacao).toBeVisible()
    await expect(horarioRecuperacao).toHaveAttribute('datetime', recuperacao.checkedAt)
    await expect(modal.getByText('Incidente aberto', { exact: true })).toHaveCount(0)
  })
})
