import { expect, test } from '@playwright/test'

test('filtra problemas operacionais e restaura o catálogo', async ({ page }) => {
  const agora = new Date().toISOString()

  await page.route('**/api/services', route => route.fulfill({
    json: [
      {
        id: 'govpi',
        name: 'Portal de Serviços Gov.pi',
        category: 'Serviços gerais',
        url: 'https://pidigital.pi.gov.br/',
        status: 'online',
        httpStatus: 200,
        checkedAt: agora,
      },
      {
        id: 'portal-servidor',
        name: 'Portal do Servidor',
        category: 'Servidor',
        url: 'https://pidigital.pi.gov.br/app/app-perfil-servidor',
        status: 'offline',
        httpStatus: null,
        erroChecagem: 'CERT_HAS_EXPIRED',
        checkedAt: agora,
      },
    ],
  }))

  await page.goto('/')

  const cartoes = page.locator('.service-list').getByRole('article')
  const portal = cartoes.filter({
    has: page.getByRole('heading', { name: 'Portal do Servidor', exact: true }),
  })

  await expect(cartoes).toHaveCount(9)
  await page.getByRole('button', { name: 'Ver problemas (1)', exact: true }).click()

  await expect(cartoes).toHaveCount(1)
  await expect(portal.getByText('Página: Certificado TLS expirado')).toBeVisible()

  await page.getByRole('button', { name: 'Ver todos (9)', exact: true }).click()
  await expect(cartoes).toHaveCount(9)
  await expect(
    page.getByRole('heading', { name: 'Portal de Serviços Gov.pi', exact: true }),
  ).toBeVisible()
})
