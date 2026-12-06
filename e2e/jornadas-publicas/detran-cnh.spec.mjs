import { expect, test } from '@playwright/test'
import { mkdir, rename, writeFile } from 'node:fs/promises'

const catalogo = 'https://portal.pi.gov.br/detran/servicos-de-cnh/'
const hostRenovacao = 'app-portal-detran-renovacao.etipi.pi.gov.br'

test('verifica a entrada pública da renovação de CNH', async ({ page }) => {
  const etapas = []

  // A jornada é somente leitura: bloqueia envios e não usa uma sessão pessoal.
  await page.route('**/*', route => {
    return ['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())
      ? route.continue()
      : route.abort()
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

  async function abrir(url, etapa, descricao) {
    let resposta
    try {
      resposta = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 10_000 })
    } catch (erro) {
      const codigoNavegador = String(erro.message ?? '').match(/\bnet::(ERR_[A-Z0-9_]+)\b/)?.[1]
      etapa.codigoErro = erro.name === 'TimeoutError'
        ? 'TIMEOUT'
        : codigoNavegador ?? 'FALHA_DE_NAVEGACAO'

      if (etapa.codigoErro === 'TIMEOUT') {
        throw new Error(`Tempo limite de 10 s ao abrir ${descricao}.`)
      }

      throw new Error(`Falha ao abrir ${descricao}: ${etapa.codigoErro}.`)
    }

    etapa.http = resposta?.status() ?? null
    if (!resposta?.ok()) throw new Error(`${descricao} não retornou uma resposta HTTP bem-sucedida.`)
  }

  let destino

  try {
    await medir('Abrir o catálogo oficial de CNH', async etapa => {
      await abrir(catalogo, etapa, 'o catálogo de CNH')
      try {
        await expect(page.getByRole('heading', { name: 'Serviços de CNH', exact: true })).toBeVisible()
      } catch {
        throw new Error('O título Serviços de CNH não apareceu.')
      }
    })

    await medir('Localizar o link de renovação', async () => {
      const link = page.locator(`a[href^="https://${hostRenovacao}/"], a[href="https://${hostRenovacao}"]`)
        .filter({ visible: true })
        .first()
      let href
      try {
        await expect(link).toBeVisible()
        href = await link.getAttribute('href')
      } catch {
        throw new Error('O link Renovação de CNH não apareceu.')
      }

      destino = href ? new URL(href, page.url()) : null
      if (destino?.protocol !== 'https:' || destino.hostname !== hostRenovacao) {
        throw new Error('O endereço do serviço mudou ou não corresponde ao destino oficial esperado.')
      }
    })

    await medir('Abrir renovação e verificar a entrada', async etapa => {
      await abrir(destino.href, etapa, 'a entrada da renovação de CNH')

      const entrada = page.getByRole('button', { name: /entrar|login|acessar com/i })
        .or(page.getByRole('link', { name: /entrar|login|acessar com/i }))
        .or(page.getByRole('textbox', { name: /cpf/i }))
        .filter({ visible: true })
        .first()

      try {
        await expect(entrada).toBeVisible({ timeout: 5_000 })
      } catch {
        throw new Error('A página respondeu, mas o controle de autenticação esperado não foi confirmado.')
      }
    })
  } finally {
    const relatorio = {
      id: 'detran-cnh',
      origem: 'portal-publico-oficial',
      executadoEm: new Date().toISOString(),
      concluida: etapas.length === 3 && etapas.every(etapa => etapa.passou),
      etapas,
    }

    const pasta = new URL('../../backend/data/', import.meta.url)
    const temporario = new URL('jornada-publica-detran-cnh.tmp', pasta)
    await mkdir(pasta, { recursive: true })
    await writeFile(temporario, JSON.stringify(relatorio, null, 2), 'utf8')
    await rename(temporario, new URL('jornada-publica-detran-cnh.json', pasta))
  }
})