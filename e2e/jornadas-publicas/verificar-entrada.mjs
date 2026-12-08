import { expect } from '@playwright/test'

export const prazo = 7_000

export function enderecoPublico(valor) {
  const url = new URL(valor)
  return url.protocol === 'https:' ? url.origin + url.pathname : null
}

function classificar(http, codigo) {
  if ([401, 403, 429].includes(http) || codigo === 'ACESSO_RESTRITO') return 'bloqueio_monitor'
  if (http >= 500 || codigo === 'ERR_CERT_DATE_INVALID') return 'falha_servico'
  if (codigo || !http) return 'inconclusiva'
  return 'mudanca_interface'
}

export async function verificarEntrada(page, { id, verificar, consultaPublica }) {
  const inicio = performance.now()
  const etapas = []
  const rede = new Map()
  const contexto = page.context()

  await contexto.route('**/*', route => {
    const pedido = route.request()
    if (['GET', 'HEAD', 'OPTIONS'].includes(pedido.method()) || consultaPublica?.(pedido)) {
      return route.fallback()
    }
    return route.abort()
  })

  function registrar(pedido, evidencia) {
    if (!['document', 'xhr', 'fetch'].includes(pedido.resourceType())) return
    if (!['GET', 'POST'].includes(pedido.method())) return
    const url = enderecoPublico(pedido.url())
    if (url) rede.set(url, { url, ...evidencia })
  }

  contexto.on('response', resposta => registrar(resposta.request(), {
    http: resposta.status(),
    tipoConteudo: resposta.headers()['content-type'],
  }))
  contexto.on('requestfailed', pedido => registrar(pedido, {
    codigoErro: pedido.failure()?.errorText?.match(/ERR_[A-Z0-9_]+/)?.[0] ?? 'FALHA_DE_REDE',
  }))

  async function medir(nome, url, detalhe, executar, dependencias = []) {
    if (etapas.at(-1)?.passou === false) return
    const comeco = performance.now()
    const etapa = { nome, url: enderecoPublico(url), passou: false, http: null, detalhe }
    etapas.push(etapa)
    try {
      await executar(etapa)
      etapa.passou = true
    } catch (erro) {
      const evidencia = [...dependencias.map(enderecoPublico), etapa.url]
        .map(item => rede.get(item))
        .find(item => item && (item.http >= 400 || (item.codigoErro && item.codigoErro !== 'ERR_ABORTED')))
      if (evidencia) {
        etapa.urlEvidencia = evidencia.url
        etapa.http = evidencia.http ?? null
        etapa.codigoErro = evidencia.codigoErro
      }
      etapa.codigoErro ??= erro.message.match(/\bnet::(ERR_[A-Z0-9_]+)\b/)?.[1]
      etapa.http ??= rede.get(etapa.url)?.http ?? null
      if (erro.name === 'TimeoutError' && !etapa.http) etapa.codigoErro ??= 'TIMEOUT'
      if (/\/login\b|\/signin\b/.test(new URL(page.url()).pathname) && !etapa.url.includes('/auth/')) {
        etapa.codigoErro ??= 'ACESSO_RESTRITO'
      }
      etapa.detalhe = `Critério não confirmado · ${detalhe}`
      etapa.resultado = classificar(etapa.http, etapa.codigoErro)
    } finally {
      etapa.http ??= rede.get(etapa.url)?.http ?? null
      etapa.duracaoMs = Math.round(performance.now() - comeco)
    }
  }

  await verificar(page, { medir, rede })
  const falha = etapas.find(etapa => !etapa.passou)
  return {
    id,
    executadoEm: new Date().toISOString(),
    concluida: !falha,
    resultado: falha?.resultado ?? 'sucesso',
    duracaoMs: Math.round(performance.now() - inicio),
    ultimaEtapaBemSucedida: etapas.findLast(etapa => etapa.passou)?.nome ?? null,
    primeiraEtapaComFalha: falha?.nome ?? null,
    etapas,
  }
}

export async function abrir(page, url, etapa) {
  const resposta = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 10_000 })
  etapa.http = resposta?.status() ?? null
  if (!resposta?.ok()) throw new Error('Resposta HTTP sem sucesso.')
  if (/just a moment|access denied|captcha|acesso negado/i.test(await page.title())) {
    etapa.codigoErro = 'ACESSO_RESTRITO'
    throw new Error('Tela de verificação de acesso.')
  }
}

export async function visivel(...controles) {
  for (const controle of controles) await expect(controle).toBeVisible({ timeout: prazo })
}

export async function linkOficial(page, link, destinos) {
  await visivel(link)
  const href = await link.getAttribute('href')
  if (!href) throw new Error('Link sem destino.')
  const url = new URL(href, page.url())
  if (url.username || url.password || !destinos.includes(enderecoPublico(url))) {
    throw new Error('Destino diferente do endereço oficial esperado.')
  }
  return url
}
