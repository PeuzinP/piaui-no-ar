import { expect, test } from '@playwright/test'
import { mkdir, rename, writeFile } from 'node:fs/promises'

const portal = 'https://www.diario.pi.gov.br/doe/'
const hostOficial = new URL(portal).hostname

test('verifica a entrega de uma edição pública do Diário Oficial', async ({ page }) => {
  const etapas = []
  let edicao = null

  if (process.env.DIARIO_DIAGNOSTICO === '1') {
    function identificar(requisicao) {
      const url = new URL(requisicao.url())
      return `${requisicao.method()} ${url.origin}${url.pathname}`
    }

    page.on('request', requisicao => {
      if (requisicao.method() === 'POST') {
        console.log('[POST observado]', identificar(requisicao))
      }
    })

    page.on('response', resposta => {
      const requisicao = resposta.request()
      if (['xhr', 'fetch'].includes(requisicao.resourceType())) {
        console.log('[Consulta]', resposta.status(), identificar(requisicao))
      }
    })

    page.on('requestfailed', requisicao => {
      if (['xhr', 'fetch'].includes(requisicao.resourceType())) {
        console.log('[Consulta falhou]', identificar(requisicao),
          requisicao.failure()?.errorText)
      }
    })
  }

  await page.route('**/*', route => {
    const requisicao = route.request()
    const url = new URL(requisicao.url())
    const leituraPublica = ['GET', 'HEAD', 'OPTIONS'].includes(requisicao.method())
    const consultaEdicoes = requisicao.method() === 'POST'
      && ['xhr', 'fetch'].includes(requisicao.resourceType())
      && url.origin === 'https://www.diario.pi.gov.br'
      && url.pathname === '/doe/Api/listardiarios.json'

    return leituraPublica || consultaEdicoes ? route.continue() : route.abort()
  })

  async function medir(nome, verificar) {
    const inicio = performance.now()
    const etapa = { nome, passou: false, http: null }
    etapas.push(etapa)

    try {
      await verificar(etapa)
      etapa.passou = true
    } catch (erro) {
      etapa.detalhe = erro.message
      throw erro
    } finally {
      etapa.duracaoMs = Math.round(performance.now() - inicio)
    }
  }

  try {
    await medir('Abrir o portal do Diário Oficial', async etapa => {
      let resposta
      try {
        resposta = await page.goto(portal, { waitUntil: 'domcontentloaded', timeout: 10_000 })
      } catch (erro) {
        const codigo = String(erro.message ?? '').match(/\bnet::(ERR_[A-Z0-9_]+)\b/)?.[1]
        throw new Error(erro.name === 'TimeoutError'
          ? 'Tempo limite de 10 s ao abrir o portal.'
          : `Falha de navegação: ${codigo ?? 'sem código do navegador'}.`)
      }

      etapa.http = resposta?.status() ?? null
      if (!resposta?.ok()) throw new Error('O portal não respondeu com sucesso.')

      const titulo = page.getByRole('heading', { name: 'Diário Oficial do Piauí', exact: true })
        .filter({ visible: true })
        .first()

      try {
        await expect(titulo).toBeVisible({ timeout: 5_000 })
      } catch {
        throw new Error('A página respondeu, mas o título do Diário Oficial não apareceu.')
      }
    })

    await medir('Localizar o link de uma edição', async () => {
      const link = page.locator('a[href*="/files/diarios/anexo/"][href*=".pdf" i]')
        .filter({ visible: true })
        .first()

      let href
      try {
        await expect(link).toBeVisible({ timeout: 8_000 })
        href = await link.getAttribute('href')
      } catch {
        throw new Error('A listagem não apresentou um link visível de PDF no formato esperado.')
      }

      const url = href ? new URL(href, page.url()) : null
      if (url?.protocol !== 'https:' || url.hostname !== hostOficial ||
          !url.pathname.startsWith('/doe/files/diarios/anexo/') ||
          !url.pathname.toLowerCase().endsWith('.pdf')) {
        throw new Error('O link encontrado não corresponde ao endereço oficial de publicação esperado.')
      }

      edicao = url
    })

    await medir('Verificar o início da entrega do PDF', async etapa => {
      let resposta
      try {
        resposta = await fetch(edicao, {
          headers: { Range: 'bytes=0-31' },
          redirect: 'manual',
          signal: AbortSignal.timeout(10_000),
        })
      } catch (erro) {
        const codigo = erro.cause?.code ?? erro.code ?? erro.name
        throw new Error(`Falha ao consultar o PDF: ${codigo}.`)
      }

      etapa.http = resposta.status
      const leitor = resposta.body?.getReader()

      try {
        if (![200, 206].includes(resposta.status) || !leitor) {
          throw new Error('O servidor não iniciou a entrega do arquivo.')
        }

        let prefixo = Buffer.alloc(0)
        while (prefixo.length < 5) {
          const { done, value } = await leitor.read()
          if (done) break
          prefixo = Buffer.concat([prefixo, Buffer.from(value.subarray(0, 5 - prefixo.length))])
        }

        if (prefixo.toString('ascii') !== '%PDF-') {
          throw new Error('O conteúdo recebido não começou com a assinatura de um PDF.')
        }
      } finally {
        await leitor?.cancel().catch(() => {})
      }
    })
  } finally {
    const pasta = new URL('../../backend/data/', import.meta.url)
    const temporario = new URL('jornada-publica-diario-oficial.tmp', pasta)
    const relatorio = {
      id: 'diario-oficial',
      origem: 'portal-publico-oficial',
      executadoEm: new Date().toISOString(),
      concluida: etapas.length === 3 && etapas.every(etapa => etapa.passou),
      etapas,
    }

    await mkdir(pasta, { recursive: true })
    await writeFile(temporario, JSON.stringify(relatorio, null, 2), 'utf8')
    await rename(temporario, new URL('jornada-publica-diario-oficial.json', pasta))
  }
})