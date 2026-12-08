import { expect, test } from '@playwright/test'

const checagemEm = '2026-12-06T19:40:28.000Z'
const jornadaEm = '2026-12-08T13:45:44.000Z'
const urlEvidencia = `https://api-laibr.cgu.gov.br/publico/busca/pedidos/orgaos/${'segmento-longo-'.repeat(18)}`
const etapas = [
  'Abrir Acesso à Informação no Fala.BR',
  'Verificar a transição do Fala.BR para o Informa.BR',
  'Localizar a Busca LAI no Informa.BR',
  'Abrir a tela pública Busca LAI',
  'Verificar a resposta do filtro público de órgãos',
].map((nome, indice) => ({
  nome, passou: indice !== 4, http: indice === 4 ? 403 : 200, duracaoMs: 190 + indice,
  detalhe: indice === 4 ? 'A tela abriu; a chamada para o filtro de órgãos foi bloqueada.' : 'Controle público verificado.',
  ...(indice === 4 && { url: 'https://informabr.cgu.gov.br/busca', urlEvidencia }),
}))

const servicos = [
  { id: 'fala-br', name: 'Acesso à informação', category: 'Transparência', url: 'https://falabr.cgu.gov.br/',
    jornadaPublica: 'Busca pública verificada', status: 'online', checkedAt: checagemEm, httpStatus: 200,
    falhaAtualizacao: { tentadoEm: jornadaEm, codigo: 'ECONNRESET' } },
  { id: 'portal-servidor', name: 'Portal do Servidor', category: 'Servidor',
    url: 'https://pidigital.pi.gov.br/app/app-perfil-servidor', status: 'online' },
]

async function abrirPainel(page) {
  await page.clock.install({ time: new Date('2026-12-08T14:00:00Z') })
  await page.route('**/api/services', route => route.fulfill({ json: servicos }))
  await page.route('**/api/jornadas-publicas/fala-br', route => route.fulfill({
    json: { concluida: false, resultado: 'bloqueio_monitor', executadoEm: jornadaEm, duracaoMs: 4550,
      ultimaEtapaBemSucedida: etapas[3].nome, primeiraEtapaComFalha: etapas[4].nome, etapas },
  }))
  await page.goto('/')
}

async function posicao(page, cartao) {
  return {
    lista: await page.locator('.service-list').evaluate(el => el.getBoundingClientRect().height),
    cartao: await cartao.evaluate(el => el.getBoundingClientRect().height),
    scroll: await page.evaluate(() => window.scrollY),
  }
}

for (const { nome, largura, altura, celular } of [
  { nome: 'desktop largo', largura: 1920, altura: 820, celular: false },
  { nome: 'celular', largura: 390, altura: 780, celular: true },
]) {
  test.describe(nome, () => {
    test.use({ viewport: { width: largura, height: altura }, isMobile: celular, hasTouch: celular })

    test('mantém navegação, altura e rolagem da lista ao abrir e fechar os dois modais', async ({ page }) => {
      const telas = []
      await page.route('**/api/services/*/history', route => {
        const id = new URL(route.request().url()).pathname.split('/').at(-2)
        telas.push(id)
        return route.fulfill({ json: { checagens: [
          { checkedAt: jornadaEm, status: 'online', httpStatus: 200, responseTimeMs: 16 },
          { checkedAt: '2026-12-08T12:00:00Z', status: 'offline', httpStatus: 503, responseTimeMs: 123 },
        ] } })
      })
      await abrirPainel(page)
      const barra = page.locator('.topbar')
      const conteudo = page.locator('.conteudo-painel')
      const nav = await barra.boundingBox()
      const principal = await conteudo.boundingBox()
      expect(nav.x).toBe(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largura)
      if (celular) {
        expect(principal.y).toBeGreaterThanOrEqual(nav.y + nav.height)
        await page.getByRole('navigation').getByRole('link', { name: 'Serviços' }).click()
        await expect(page).toHaveURL(/#catalogo$/)
      } else {
        expect(principal.x).toBeGreaterThan(nav.width)
        const larguraUtil = await page.evaluate(() => document.body.clientWidth)
        expect(principal.x - nav.width).toBeCloseTo(larguraUtil - principal.x - principal.width)
      }

      const cartao = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Acesso à informação' }) })
      await expect(cartao.getByText('Página: Checagem desatualizada')).toBeVisible()
      await expect(cartao.getByText('Atualização falhou · Conexão interrompida')).toBeVisible()
      await expect(cartao.getByText('Jornada pública: Bloqueio ao monitor')).toBeVisible()
      await expect(cartao.locator('.page-reading time')).toHaveAttribute('datetime', checagemEm)
      await expect(cartao.locator('.jornada time')).toHaveAttribute('datetime', jornadaEm)
      const botaoJornada = cartao.getByRole('button', { name: 'Jornada pública' })
      await botaoJornada.scrollIntoViewIfNeeded()
      await botaoJornada.focus()
      const antes = await posicao(page, cartao)
      await page.keyboard.press('Enter')

      const jornada = page.getByRole('dialog', { name: 'Jornada pública Acesso à informação' })
      const fecharJornada = jornada.getByRole('button', { name: 'Fechar' })
      await expect(jornada).toBeVisible()
      await expect(fecharJornada).toBeFocused()
      await expect(jornada.getByText('Bloqueio ao monitor', { exact: true })).toBeVisible()
      await expect(jornada.getByText('4550 ms')).toBeVisible()
      const etapasModal = jornada.getByRole('listitem')
      await expect(etapasModal).toHaveCount(5)
      const filtro = etapasModal.last()
      await expect(filtro).toHaveAttribute('data-impediu', 'true')
      await expect(filtro.getByText('HTTP 403 · 194 ms')).toBeVisible()
      expect(await posicao(page, cartao)).toEqual(antes)

      const evidencias = filtro.getByText('Ver evidências', { exact: true })
      await expect(filtro.getByText(urlEvidencia, { exact: true })).toBeHidden()
      await page.keyboard.press('Shift+Tab')
      await expect(evidencias).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(filtro.getByText(urlEvidencia, { exact: true })).toBeVisible()
      const corpo = jornada.getByRole('region', { name: 'Detalhes de Acesso à informação' })
      const medidas = await corpo.evaluate(el => {
        el.scrollTop = el.scrollHeight
        return { interno: el.scrollTop, largura: el.clientWidth, conteudo: el.scrollWidth }
      })
      expect(medidas.interno).toBeGreaterThan(0)
      expect(medidas.conteudo).toBeLessThanOrEqual(medidas.largura)
      await expect(fecharJornada).toBeInViewport()
      await page.keyboard.press('Tab')
      await expect(fecharJornada).toBeFocused()
      expect(await posicao(page, cartao)).toEqual(antes)
      await page.keyboard.press('Escape')
      await expect(jornada).toHaveCount(0)
      await expect(botaoJornada).toBeFocused()
      expect(await posicao(page, cartao)).toEqual(antes)

      const servidor = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Portal do Servidor' }) })
      const botaoHistorico = servidor.getByRole('button', { name: 'Checagens recentes' })
      await botaoHistorico.scrollIntoViewIfNeeded()
      await botaoHistorico.focus()
      const antesHistorico = await posicao(page, servidor)
      await page.keyboard.press('Space')
      const historico = page.getByRole('dialog', { name: 'Checagens recentes Portal do Servidor' })
      const tabela = historico.getByRole('table', { name: 'Últimas checagens de página' })
      await expect(tabela.getByRole('cell', { name: 'HTTP 503' })).toBeVisible()
      await expect(tabela.getByRole('cell', { name: '123 ms' })).toBeVisible()
      const colunas = await tabela.locator('tbody tr').first().getByRole('cell').all()
      const [horario, resultado] = await Promise.all(colunas.slice(0, 2).map(celula => celula.boundingBox()))
      if (celular) expect(resultado.y).toBeGreaterThan(horario.y)
      else expect(resultado.y).toBe(horario.y)
      expect(telas).toContain('portal-servidor')
      expect(telas.every(id => id === 'portal-servidor')).toBe(true)
      expect(await posicao(page, servidor)).toEqual(antesHistorico)
      await historico.getByRole('button', { name: 'Fechar' }).click()
      await expect(historico).toHaveCount(0)
      await expect(botaoHistorico).toBeFocused()
      expect(await posicao(page, servidor)).toEqual(antesHistorico)
    })
  })
}

test('expõe carregamento, vazio e erro de consulta no modal de checagens', async ({ page }) => {
  let liberar
  const resposta = new Promise(resolve => { liberar = resolve })
  let erro = false
  await page.route('**/api/services/fala-br/history', async route => {
    await resposta
    return route.fulfill(erro ? { status: 503 } : { json: { checagens: [] } })
  })
  await abrirPainel(page)
  const cartao = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Acesso à informação' }) })
  const botao = cartao.getByRole('button', { name: 'Checagens recentes' })
  await botao.click()
  const modal = page.getByRole('dialog', { name: 'Checagens recentes Acesso à informação' })
  await expect(modal.getByRole('status')).toHaveText('Carregando histórico…')
  liberar()
  await expect(modal.getByRole('status')).toHaveText('Nenhuma checagem nas últimas 24 horas.')
  await page.keyboard.press('Escape')
  await expect(botao).toBeFocused()
  erro = true
  await botao.click()
  await expect(modal.getByRole('status')).toHaveText(/Não foi possível carregar o histórico/)
})
