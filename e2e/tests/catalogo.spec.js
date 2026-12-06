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
        { nome: 'Serviço encontrado', status: 'failed', duracaoMs: 100, etapa: 'Consultar catálogo', detalhe: 'O serviço esperado não foi encontrado no catálogo recebido.' },
      ],
    },
  }))

  await page.goto('/')

  await page.getByText('Saúde do monitor', { exact: true }).click()
  const painel = page.getByRole('region', { name: 'Diagnóstico da aplicação' })
  await expect(painel).toBeVisible()
  await expect(painel.getByText('2 testes')).toBeVisible()
  await expect(painel.getByText('Página carregada — Passou (50 ms)')).toBeVisible()
  await expect(painel.getByText('Serviço encontrado — Falhou (100 ms)')).toBeVisible()
  await expect(painel.getByText('Etapa: Consultar catálogo')).toBeVisible()
  await expect(painel.getByText('O serviço esperado não foi encontrado no catálogo recebido.')).toBeVisible()
})

test('exibe o resultado da jornada no GitHub Actions', async ({ page }) => {
  await page.route('**/api/github-actions', route => route.fulfill({
    json: {
      disponivel: true,
      nome: 'Jornada do catálogo',
      branch: 'main',
      estado: 'completed',
      resultado: 'success',
      inicio: '2026-12-04T17:39:55Z',
      link: 'https://github.com/PeuzinP/piaui-no-ar/actions/runs/123',
    },
  }))

  await page.goto('/')

  await page.getByText('Saúde do monitor', { exact: true }).click()
  const painel = page.getByRole('region', { name: 'Diagnóstico da aplicação' })
  await expect(painel.getByText('Execução concluída com sucesso')).toBeVisible()
  await expect(painel.getByText(/Branch main/)).toBeVisible()
  await expect(painel.getByRole('link', { name: 'Ver execução no GitHub' }))
    .toHaveAttribute('href', 'https://github.com/PeuzinP/piaui-no-ar/actions/runs/123')
})

test('avisa quando o resultado do GitHub é antigo', async ({ page }) => {
  const inicioAntigo = new Date(Date.now() - 49 * 60 * 60 * 1000).toISOString()

  await page.route('**/api/github-actions', route => route.fulfill({
    json: {
      disponivel: true,
      branch: 'main',
      estado: 'completed',
      resultado: 'success',
      inicio: inicioAntigo,
      link: 'https://github.com/PeuzinP/piaui-no-ar/actions/runs/123',
    },
  }))

  await page.goto('/')

  await page.getByText('Saúde do monitor', { exact: true }).click()
  const painel = page.getByRole('region', { name: 'Diagnóstico da aplicação' })
  await expect(painel.getByText(/última execução começou há mais de 48 horas/)).toBeVisible()
})

test('mostra quando a execução do GitHub está em andamento', async ({ page }) => {
  await page.route('**/api/github-actions', route => route.fulfill({
    json: {
      disponivel: true,
      branch: 'main',
      estado: 'in_progress',
      resultado: null,
      inicio: new Date().toISOString(),
      link: 'https://github.com/PeuzinP/piaui-no-ar/actions/runs/124',
    },
  }))

  await page.goto('/')

  await page.getByText('Saúde do monitor', { exact: true }).click()
  const painel = page.getByRole('region', { name: 'Diagnóstico da aplicação' })
  await expect(painel.getByText('Execução em andamento')).toBeVisible()
  await expect(painel.getByText(/última execução começou há mais de 48 horas/)).toHaveCount(0)
})

test('mostra quando a jornada do GitHub falha', async ({ page }) => {
  await page.route('**/api/github-actions', route => route.fulfill({
    json: {
      disponivel: true,
      branch: 'main',
      estado: 'completed',
      resultado: 'failure',
      inicio: new Date().toISOString(),
      link: 'https://github.com/PeuzinP/piaui-no-ar/actions/runs/125',
    },
  }))

  await page.goto('/')

  await page.getByText('Saúde do monitor', { exact: true }).click()
  const painel = page.getByRole('region', { name: 'Diagnóstico da aplicação' })
  await expect(painel.getByText('Execução concluída com falha')).toBeVisible()
  await expect(painel.getByRole('link', { name: 'Ver execução no GitHub' }))
    .toHaveAttribute('href', 'https://github.com/PeuzinP/piaui-no-ar/actions/runs/125')
})

test('informa quando o GitHub Actions não pode ser consultado', async ({ page }) => {
  await page.route('**/api/github-actions', route => route.fulfill({
    status: 503,
    json: {
      disponivel: false,
      motivo: 'Não foi possível consultar o GitHub Actions agora.',
    },
  }))

  await page.goto('/')

  await page.getByText('Saúde do monitor', { exact: true }).click()
  const painel = page.getByRole('region', { name: 'Diagnóstico da aplicação' })
  await expect(
    painel.getByText('Não foi possível consultar o GitHub Actions agora.')
  ).toBeVisible()
  await expect(
    painel.getByText('Execução concluída com sucesso')
  ).toHaveCount(0)
})