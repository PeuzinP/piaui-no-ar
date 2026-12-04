import { expect, test } from '@playwright/test'

const nome = 'Piauí Saúde Digital'
const destino = 'https://app.piauisaudedigital.com.br/'

test('a API local responde e identifica a aplicação', async ({ request }) => {
  const resposta = await request.get('http://127.0.0.1:3100/health')
  await expect(resposta).toBeOK()
  expect(await resposta.json()).toMatchObject({
    status: 'ok',
    app: 'Piauí no Ar API',
  })
})

test('o cidadão encontra o acesso à saúde no catálogo mobile', async ({ page }) => {
  if (process.env.DEMO_CATALOGO_VAZIO === '1') {
    await page.route('**/api/services', route => route.fulfill({ json: [] }))
  }

  await test.step('Abrir a página e conferir a resposta do catálogo', async () => {
    const carregamento = page.waitForResponse('**/api/services')
    await page.goto('/')
    const resposta = await carregamento
    expect(resposta.status(), 'Resposta da API pelo proxy').toBe(200)
    expect(await resposta.json(), 'Serviço esperado no catálogo').toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'piaui-saude-digital', name: nome }),
      ]),
    )
  })

  await test.step('Localizar o cartão e conferir o destino do botão', async () => {
    const titulo = page.getByRole('heading', { name: nome })
    const cartao = page.getByRole('article').filter({ has: titulo })
    const acesso = cartao.getByRole('link', { name: 'Acessar página oficial' })
    await expect(acesso).toBeVisible()
    await expect(acesso).toHaveAttribute('href', destino)
  })
})

test('a interface orienta o cidadão quando o catálogo retorna 503', async ({ page }) => {
  await page.route('**/api/services', route => route.fulfill({ status: 503, body: '' }))
  await page.goto('/')
  await expect(page.getByText(/Não foi possível carregar os serviços/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Acessar página oficial' })).toHaveCount(0)
})


test('a busca filtra os serviços pelo nome', async ({ page }) => {
  await page.goto('/')

  const busca = page.getByRole('searchbox', { name: 'Buscar serviço' })
  const saude = page.getByRole('heading', { name: 'Piauí Saúde Digital' })
  const govpi = page.getByRole('heading', { name: 'Portal de Serviços Gov.pi' })

  await expect(saude).toBeVisible()
  await expect(govpi).toBeVisible()

  await busca.fill('saude')
  await expect(saude).toBeVisible()
  await expect(govpi).toHaveCount(0)

  await busca.fill('xyz')
  await expect(page.getByText('Nenhum serviço encontrado para essa busca.')).toBeVisible()
  await expect(saude).toHaveCount(0)

  await busca.clear()
  await expect(saude).toBeVisible()
  await expect(govpi).toBeVisible()
})

test('filtra por categoria e busca combinadas', async ({ page }) => {
  await page.goto('/')

  const categoria = page.getByLabel('Categoria')
  const busca = page.getByRole('searchbox', { name: 'Buscar serviço' })
  const saude = page.getByRole('heading', { name: 'Piauí Saúde Digital' })
  const govpi = page.getByRole('heading', { name: 'Portal de Serviços Gov.pi' })

  await expect(saude).toBeVisible()
  await categoria.selectOption({ label: 'Saúde' })
  await expect(saude).toBeVisible()
  await expect(govpi).toHaveCount(0)

  await busca.fill('gov')
  await expect(page.getByText('Nenhum serviço encontrado para essa busca.')).toBeVisible()

  await categoria.selectOption({ label: 'Todas as categorias' })
  await expect(govpi).toBeVisible()
  await expect(saude).toHaveCount(0)

  await busca.clear()
  await expect(saude).toBeVisible()
  await expect(govpi).toBeVisible()
})

test('exibe os resultados no painel de diagnóstico', async ({ page }) => {
  await page.route('**/api/diagnostics', route => route.fulfill({
    json: {
      disponivel: true,
      inicio: '2026-12-04T17:23:21.586Z',
      duracaoMs: 150,
      total: 2,
      testes: [
        { nome: 'Página carregada', status: 'passed', duracaoMs: 50 },
        { nome: 'Serviço encontrado', status: 'failed', duracaoMs: 100 },
      ],
    },
  }))

  await page.goto('/')

  const painel = page.getByRole('region', { name: 'Diagnóstico da aplicação' })
  await expect(painel).toBeVisible()
  await expect(painel.getByText('2 testes')).toBeVisible()
  await expect(painel.getByText('Página carregada — Passou (50 ms)')).toBeVisible()
  await expect(painel.getByText('Serviço encontrado — failed (100 ms)')).toBeVisible()
})