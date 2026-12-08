import { expect } from '@playwright/test'

export const portal = 'https://transparencia.pi.gov.br'
export const api = 'https://api.transparencia.pi.gov.br'
const exercicio = '2024'
const mes = 'Dezembro'
const orgao = 'SECRETARIA DA EDUCAÇÃO'
const periodo = '/2024/12/12/'
const rotaDespesas = '/api/v2/despesas'
const timeout = 7_000

function classificar(http, codigo, interfaceEsperada) {
  if ([401, 403, 429].includes(http) || codigo === 'DESAFIO_DE_ACESSO') return 'bloqueio_monitor'
  if (http >= 500 || codigo === 'ERR_CERT_DATE_INVALID') return 'falha_servico'
  if (http === 404 || (interfaceEsperada && !codigo && http < 400)) return 'mudanca_interface'
  return 'inconclusiva'
}

export async function verificarDespesas(page) {
  const inicio = performance.now()
  const etapas = []
  const respostas = new Map()
  const consulta = url => url.origin === api && url.pathname === rotaDespesas + periodo
    && url.searchParams.get('orgao_id') === '14' && url.searchParams.get('page') === '1'
  const chave = url => consulta(url) ? 'consulta-filtrada' : url.pathname

  function observar(url, evidencia) {
    const endereco = new URL(url)
    if (endereco.origin !== api || !endereco.pathname.startsWith(rotaDespesas + '/')) return
    respostas.set(chave(endereco), { ...evidencia, url: endereco.origin + endereco.pathname })
  }

  await page.route('**/*', route => {
    const pedido = route.request()
    const origem = new URL(pedido.url()).origin
    return [portal, api].includes(origem) && ['GET', 'HEAD', 'OPTIONS'].includes(pedido.method())
      ? route.fallback()
      : route.abort()
  })
  page.on('response', resposta => observar(resposta.url(), { http: resposta.status() }))
  page.on('requestfailed', pedido => observar(pedido.url(), {
    codigoErro: pedido.failure()?.errorText?.match(/ERR_[A-Z0-9_]+/)?.[0],
  }))

  async function medir(nome, verificar) {
    const comeco = performance.now()
    const etapa = { nome, passou: false, http: null }
    etapas.push(etapa)
    try {
      await verificar(etapa)
      etapa.passou = true
    } catch (erro) {
      etapa.codigoErro ??= erro.message.match(/\bnet::(ERR_[A-Z0-9_]+)\b/)?.[1]
      if (!etapa.codigoErro && erro.name === 'TimeoutError' && !etapa.interfaceEsperada) {
        etapa.codigoErro = 'TIMEOUT'
      }
      etapa.resultado = classificar(etapa.http, etapa.codigoErro, etapa.interfaceEsperada)
      etapa.detalhe ??= 'O controle ou resultado esperado não foi confirmado.'
    } finally {
      delete etapa.interfaceEsperada
      etapa.duracaoMs = Math.round(performance.now() - comeco)
    }
    return etapa.passou
  }

  async function confirmar(texto, verificar, etapa, chaves = []) {
    etapa.detalhe = texto
    try {
      await verificar()
    } catch (erro) {
      const diagnostico = chaves.map(item => respostas.get(item)).find(item =>
        item && (item.http >= 400 || (item.codigoErro && item.codigoErro !== 'ERR_ABORTED')),
      )
      if (diagnostico) Object.assign(etapa, diagnostico)
      throw erro
    }
    delete etapa.detalhe
  }

  async function selecionar(controle, opcao) {
    await expect(controle).toBeVisible({ timeout })
    if ((await controle.innerText()).trim() === opcao) return
    await controle.click({ timeout })
    await page.getByRole('option', { name: opcao, exact: true }).click({ timeout })
    await expect(controle).toHaveText(opcao, { timeout })
  }

  const abriu = await medir('Abrir o Portal da Transparência', async etapa => {
    etapa.url = portal + '/'
    etapa.detalhe = 'A página inicial do Portal da Transparência não respondeu com sucesso.'
    const resposta = await page.goto(etapa.url, { waitUntil: 'domcontentloaded', timeout: 10_000 })
    etapa.http = resposta?.status() ?? null
    if (!resposta?.ok()) throw new Error()
    if (/just a moment|access denied|captcha|acesso negado/i.test(await page.title())) {
      etapa.codigoErro = 'DESAFIO_DE_ACESSO'
      etapa.detalhe = 'O navegador recebeu uma tela de verificação de acesso.'
      throw new Error()
    }
    etapa.interfaceEsperada = true
    await confirmar('O título do Portal da Transparência não apareceu.', () =>
      expect(page).toHaveTitle(/Portal da Transparência/i, { timeout }), etapa)
  })

  const abriuDespesas = abriu && await medir('Abrir Despesas pelo cartão da página inicial', async etapa => {
    etapa.interfaceEsperada = true
    etapa.url = portal + '/despesas'
    await confirmar('O cartão Despesas ou a página oficial de consulta não apareceu.', async () => {
      await page.getByRole('link', { name: /^Despesas:/i }).click({ timeout })
      await expect(page).toHaveURL(/^https:\/\/transparencia\.pi\.gov\.br\/despesas\/?(?:\?|$)/, { timeout })
      await expect(page.getByRole('heading', { name: 'Despesas', exact: true })).toBeVisible({ timeout })
    }, etapa)
  })

  const filtrou = abriuDespesas && await medir('Aplicar exercício, referências e órgão', async etapa => {
    etapa.interfaceEsperada = true
    etapa.url = portal + '/despesas'
    await confirmar('Não foi possível selecionar dezembro de 2024 e Secretaria da Educação.', async () => {
      await selecionar(page.locator('#select-execicio'), exercicio)
      await selecionar(page.locator('#select-referencia-ate'), mes)
      await selecionar(page.locator('#select-referencia-de'), mes)
      const campoOrgao = page.locator('#select-orgao')
      await campoOrgao.locator('..').getByRole('button', { name: 'Abrir', exact: true }).click({ timeout })
      await page.getByRole('option', { name: orgao, exact: true }).click({ timeout })
      await expect(campoOrgao).toHaveValue(orgao, { timeout })
      await expect.poll(() => {
        const filtros = new URL(page.url()).searchParams
        return ['exercicio', 'referencia_de', 'referencia_ate', 'orgao_id'].map(campo => filtros.get(campo))
      }, { timeout }).toEqual([exercicio, '12', '12', '14'])
    }, etapa, [`${rotaDespesas}/exercicios/`, `${rotaDespesas}/referencias/2024/`,
      `${rotaDespesas}/orgaos${periodo}`])
    etapa.detalhe = 'Exercício 2024 · dezembro a dezembro · órgão 14 (Secretaria da Educação).'
  })

  if (filtrou) await medir('Verificar resultado da consulta filtrada', async etapa => {
    etapa.url = api + rotaDespesas + periodo
    etapa.detalhe = 'A consulta pública filtrada não retornou HTTP 200.'
    await expect.poll(() => respostas.get('consulta-filtrada'), { timeout }).toBeDefined()
    Object.assign(etapa, respostas.get('consulta-filtrada'))
    if (etapa.http !== 200) throw new Error()
    etapa.interfaceEsperada = true
    await confirmar('A resposta HTTP 200 chegou, mas a coluna Empenhado não apareceu na tabela.', () =>
      expect(page.getByRole('columnheader', { name: 'Empenhado', exact: true })).toBeVisible({ timeout }),
    etapa)
    etapa.interfaceEsperada = false
    await confirmar('A tabela não confirmou o órgão e o período selecionados após a resposta HTTP 200.', async () => {
      const tabela = page.getByRole('table').filter({
        has: page.getByRole('columnheader', { name: 'Empenhado', exact: true }),
      })
      const linhas = tabela.getByRole('row').filter({ has: page.getByRole('cell') })
      const linhasDoOrgao = linhas.filter({
        has: page.getByRole('cell', { name: /^14 - SECRETARIA DA EDUCAÇÃO$/i }),
      })
      const registro = linhasDoOrgao
        .filter({ has: page.getByRole('cell', { name: /^\d{2}\/12\/2024$/ }) })
        .first()
      await expect(registro).toBeVisible({ timeout })
      await expect.poll(async () => {
        const total = await linhas.count()
        return total > 0 && await linhasDoOrgao.count() === total
      }, { timeout }).toBe(true)
    }, etapa)
    etapa.detalhe = 'Tabela de despesas com pelo menos uma linha do órgão 14 emitida em dezembro de 2024.'
  })

  const primeiraFalha = etapas.find(etapa => !etapa.passou) ?? null
  return {
    id: 'transparencia',
    executadoEm: new Date().toISOString(),
    concluida: !primeiraFalha,
    resultado: primeiraFalha?.resultado ?? 'sucesso',
    duracaoMs: Math.round(performance.now() - inicio),
    ultimaEtapaBemSucedida: etapas.findLast(etapa => etapa.passou)?.nome ?? null,
    primeiraEtapaComFalha: primeiraFalha?.nome ?? null,
    etapas,
  }
}
