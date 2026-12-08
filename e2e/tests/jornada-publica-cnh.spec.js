import { expect, test } from '@playwright/test'

test('mostra falha de TLS na jornada mesmo com o catálogo de CNH disponível', async ({ page }) => {
  await page.route('**/api/services', route => route.fulfill({
    json: [{
      id: 'detran-cnh',
      name: 'Serviços de CNH',
      category: 'Trânsito',
      url: 'https://portal.pi.gov.br/detran/servicos-de-cnh/',
      status: 'online',
      jornadaPublica: 'Verificada até a entrada',
      httpStatus: 200,
      checkedAt: new Date().toISOString(),
    }],
  }))

  await page.route('**/api/incidentes/abertos', route => route.fulfill({
    json: { incidentes: [] },
  }))

  await page.route('**/api/github-actions', route => route.fulfill({
    json: { disponivel: false, motivo: 'Consulta simulada neste teste.' },
  }))

  await page.route('**/api/jornadas-publicas/detran-cnh', route => route.fulfill({
    json: {
      id: 'detran-cnh',
      origem: 'portal-publico-oficial',
      executadoEm: '2026-12-06T16:52:13.841Z',
      concluida: false,
      etapas: [
        { nome: 'Abrir o catálogo oficial de CNH', passou: true, http: 200, duracaoMs: 499 },
        { nome: 'Localizar o link de renovação', passou: true, http: null, duracaoMs: 10 },
        {
          nome: 'Abrir renovação e verificar a entrada',
          passou: false,
          http: null,
          duracaoMs: 157,
          detalhe: 'Falha ao abrir a entrada da renovação de CNH: ERR_CERT_DATE_INVALID.',
        },
      ],
    },
  }))

  await page.goto('/')

  const cartao = page.getByRole('article').filter({
    has: page.getByRole('heading', { name: 'Serviços de CNH', exact: true }),
  })

  await expect(cartao.getByText('Página: Disponível', { exact: true })).toBeVisible()
  await expect(cartao.getByText('Jornada pública: Não concluída')).toBeVisible()

  await cartao.getByRole('button', { name: 'Jornada pública' }).click()

  const modal = page.getByRole('dialog', { name: 'Jornada pública Serviços de CNH' })
  const etapaComFalha = modal.getByRole('listitem').filter({
    hasText: 'Abrir renovação e verificar a entrada',
  })

  await etapaComFalha.getByText('Ver evidências', { exact: true }).click()
  await expect(etapaComFalha.getByText('ERR_CERT_DATE_INVALID', { exact: true })).toBeVisible()
  await expect(modal.getByText('Login, preenchimento e envio da solicitação: não verificados.')).toBeVisible()
})
