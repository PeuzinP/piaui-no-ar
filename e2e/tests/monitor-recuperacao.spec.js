import { expect, test } from '@playwright/test'

test('Gov.pi falha e volta a responder', async ({ page, baseURL }) => {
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

  const falhaColeta = {
    attemptId: 'rodada-fixture:govpi',
    checkedAt: '2026-12-06T14:50:00.000Z',
    status: 'offline',
    outcome: 'no_response',
    httpStatus: null,
    erroChecagem: 'ENOTFOUND',
  }

  let recuperado = false

  // Mantém os horários da demo dentro da janela de validade do painel.
  await page.clock.install({ time: new Date('2026-12-06T15:00:00.000Z') })
  const origemLocal = new URL(baseURL).origin
  await page.route(url => url.origin !== origemLocal, route => route.abort())
  await page.route('**/api/**', route => route.fulfill({ status: 404, json: {} }))

  await page.route('**/api/services', route => route.fulfill({
    json: [{
      id: 'govpi',
      name: 'Portal de Serviços Gov.pi',
      category: 'Serviços gerais',
      description: 'Encontre e solicite serviços digitais do Governo do Piauí.',
      url: 'https://pidigital.pi.gov.br/',
      ...(recuperado ? recuperacao : {
        ...falha,
        falhaAtualizacao: { tentadoEm: falhaColeta.checkedAt, codigo: falhaColeta.erroChecagem },
      }),
    }],
  }))

  await page.route('**/api/services/govpi/history', route => route.fulfill({
    json: {
      id: 'govpi',
      checagens: recuperado ? [recuperacao, falhaColeta, falha] : [falhaColeta, falha],
    },
  }))

  await page.goto('/')

  const cartao = page.getByRole('article').filter({
    has: page.getByRole('heading', { name: 'Portal de Serviços Gov.pi' }),
  })
  const modal = page.getByRole('dialog', { name: 'Checagens recentes Portal de Serviços Gov.pi' })

  await test.step('Mostrar a falha com HTTP 503', async () => {
    await expect(cartao.getByText('Página: Indisponível', { exact: true })).toBeVisible()
    await expect(cartao.getByText('Atualização falhou · Falha de DNS', { exact: true })).toBeVisible()
    await expect(cartao.locator('.page-reading time')).toHaveAttribute('datetime', falha.checkedAt)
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
    await expect(registros).toHaveCount(3)
    await expect(registros.nth(0)).toHaveText(/Disponível.*HTTP 200/)
    await expect(registros.nth(1)).toHaveText(/Falha na coleta.*Falha de DNS.*Sem resposta/)
    await expect(registros.nth(2)).toHaveText(/Indisponível.*HTTP 503/)
  })
})

test('mostra a falha TLS legada e conserva o horário da última resposta HTTP', async ({ page, baseURL }) => {
  const resposta = { checkedAt: '2026-12-06T14:40:00.000Z', httpStatus: 200, status: 'online' }
  const tls = { checkedAt: '2026-12-06T14:50:00.000Z', httpStatus: null, status: 'offline',
    erroChecagem: 'CERT_HAS_EXPIRED' }
  const recuperacao = { ...resposta, checkedAt: '2026-12-06T15:00:00.000Z' }
  let recuperado = false

  await page.clock.install({ time: new Date('2026-12-06T15:00:00.000Z') })
  const origemLocal = new URL(baseURL).origin
  await page.route(url => url.origin !== origemLocal, route => route.abort())
  await page.route('**/api/**', route => route.fulfill({ status: 404, json: {} }))
  await page.route('**/api/services', route => route.fulfill({ json: [{
    id: 'govpi', name: 'Portal de Serviços Gov.pi', category: 'Serviços gerais',
    ...(recuperado ? recuperacao : resposta),
    ultimaTentativa: recuperado ? recuperacao : tls,
    falhaAtualizacao: recuperado ? null : { tentadoEm: tls.checkedAt, codigo: tls.erroChecagem },
  }] }))
  await page.route('**/api/services/govpi/history', route => route.fulfill({ json: {
    checagens: recuperado ? [recuperacao, tls, resposta] : [tls, resposta], incidentes: [],
  } }))
  await page.goto('/')

  const cartao = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Portal de Serviços Gov.pi' }) })
  const falha = cartao.getByText('Atualização falhou · Certificado TLS expirado', { exact: true })
  await expect(falha).toBeVisible()
  await expect(cartao.getByText('Página: Disponível', { exact: true })).toBeVisible()
  await expect(cartao.locator('.page-reading time')).toHaveAttribute('datetime', resposta.checkedAt)
  await cartao.getByRole('button', { name: 'Checagens recentes' }).click()
  const modal = page.getByRole('dialog', { name: 'Checagens recentes Portal de Serviços Gov.pi' })
  await expect(modal.locator('tbody').getByRole('row').first()).toHaveText(/Falha na coleta.*Certificado TLS expirado.*Sem resposta/)
  await expect(modal.getByText('Incidente aberto', { exact: true })).toHaveCount(0)
  await modal.getByRole('button', { name: 'Fechar' }).click()
  recuperado = true
  await page.clock.runFor(60_000)
  await expect(falha).toHaveCount(0)
  await expect(cartao.locator('.page-reading time')).toHaveAttribute('datetime', recuperacao.checkedAt)
})
