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
