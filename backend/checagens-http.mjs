import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { agruparIncidentes, semRespostaHttp } from './incidentes.mjs'

const janelaHistoricoMs = 24 * 60 * 60 * 1000
const servidorLegado = 'https://portaldoservidor.pi.gov.br/'
const categoriasPorCodigo = new Map(Object.entries({
  ENOTFOUND: 'dns', EAI_AGAIN: 'dns', EAI_FAIL: 'dns', ENODATA: 'dns',
  CERT_HAS_EXPIRED: 'tls', CERT_NOT_YET_VALID: 'tls', CERT_REVOKED: 'tls',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'tls', SELF_SIGNED_CERT_IN_CHAIN: 'tls',
  UNABLE_TO_GET_ISSUER_CERT: 'tls', UNABLE_TO_GET_ISSUER_CERT_LOCALLY: 'tls',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'tls', ERR_TLS_CERT_ALTNAME_INVALID: 'tls',
  ERR_SSL_WRONG_VERSION_NUMBER: 'tls', ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE: 'tls',
  TimeoutError: 'timeout', ETIMEDOUT: 'timeout', ERR_TLS_HANDSHAKE_TIMEOUT: 'timeout',
  UND_ERR_CONNECT_TIMEOUT: 'timeout', UND_ERR_HEADERS_TIMEOUT: 'timeout',
  ECONNREFUSED: 'transport', ECONNRESET: 'transport', ECONNABORTED: 'transport',
  ENETDOWN: 'transport', ENETUNREACH: 'transport', EHOSTUNREACH: 'transport',
  EPIPE: 'transport', UND_ERR_SOCKET: 'transport',
}))

function classificarErro(erro) {
  const causa = erro?.cause
  if (Array.isArray(causa?.errors) && causa.errors.length) {
    const codigos = new Set(causa.errors.map(item => item?.code))
    const categorias = new Set([...codigos].map(codigo => categoriasPorCodigo.get(codigo)))
    const categoria = categorias.size === 1 ? [...categorias][0] : null
    const codigo = categoria && codigos.size === 1 ? [...codigos][0] : null
    return { codigo, categoria: categoria ?? 'unknown' }
  }
  const codigo = [causa?.code, erro?.code, erro?.name].find(item => categoriasPorCodigo.has(item)) ?? null
  return { codigo, categoria: categoriasPorCodigo.get(codigo) ?? 'unknown' }
}

export async function checarServico(servico, roundId) {
  const inicio = performance.now()
  let status = 'offline'
  let httpStatus = null
  let erroChecagem = null
  let errorCategory = null

  try {
    const resposta = await fetch(servico.url, { signal: AbortSignal.timeout(10_000) })
    httpStatus = resposta.status
    status = resposta.ok ? 'online' : 'offline'
    await resposta.body?.cancel()
  } catch (erro) {
    if (httpStatus === null) {
      const { codigo, categoria } = classificarErro(erro)
      erroChecagem = codigo
      errorCategory = categoria
    }
  }

  return {
    schemaVersion: 2,
    attemptId: `${roundId}:${servico.id}`,
    roundId,
    id: servico.id,
    urlChecada: servico.url,
    status,
    httpStatus,
    outcome: httpStatus === null ? 'no_response' : 'http_response',
    errorCategory,
    erroChecagem,
    responseTimeMs: Math.round(performance.now() - inicio),
    checkedAt: new Date().toISOString(),
  }
}

function horario(registro) {
  const data = Date.parse(registro.checkedAt)
  return Number.isFinite(data) ? data : -Infinity
}

function ordenarEDeduplicar(registros) {
  const vistos = new Set()
  return registros.filter(({ attemptId }) => {
    if (!attemptId) return true
    if (vistos.has(attemptId)) return false
    vistos.add(attemptId)
    return true
  }).sort((a, b) => horario(a) - horario(b))
}

function projetar(registros) {
  const tentativas = new Map()
  const respostas = new Map()
  const legadas = new Map()
  for (const registro of registros) {
    tentativas.set(registro.id, registro)
    if (registro.httpStatus != null) respostas.set(registro.id, registro)
    if (registro.schemaVersion == null && !semRespostaHttp(registro)) legadas.set(registro.id, registro)
  }
  return { tentativas, respostas, legadas }
}

function historicoRecente(registros) {
  const limite = Date.now() - janelaHistoricoMs
  return registros.filter(({ checkedAt }) => Date.parse(checkedAt) >= limite)
}

function reterRegistros(todos, { tentativas, respostas, legadas }, idsMonitorados) {
  const preservados = new Set(historicoRecente(todos))
  for (const [id, tentativa] of tentativas) {
    preservados.add(tentativa)
    const leitura = respostas.get(id) ?? legadas.get(id)
    if (leitura) preservados.add(leitura)
  }

  // Preserva as observações usadas para reconstruir incidentes abertos.
  for (const id of idsMonitorados) {
    const leituras = todos.filter(item => item.id === id && !semRespostaHttp(item))
    const aberto = agruparIncidentes(leituras).find(item => item.estado === 'aberto')
    if (!aberto) continue
    for (const item of leituras) {
      if (item.checkedAt >= aberto.detectadoEm || item.checkedAt === aberto.ultimoSucessoEm) {
        preservados.add(item)
      }
    }
  }
  return todos.filter(item => preservados.has(item))
}

export async function abrirChecagensHttp(pasta, idsMonitorados) {
  const arquivo = new URL('ultimas-checagens.json', pasta)
  const temporario = new URL('ultimas-checagens.tmp', pasta)
  let registros = []
  let snapshotMisto
  let erroDeLeitura
  try {
    const original = await readFile(arquivo)
    const conteudo = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(original))
    if (!Array.isArray(conteudo)) {
      throw new Error('Formato inválido no arquivo de checagens.')
    }
    const invalidos = []
    const validos = conteudo.filter((item, indice) => {
      const valido = typeof item?.id === 'string' && item.id.trim() !== '' &&
        (item.checkedAt == null || typeof item.checkedAt === 'string') &&
        (item.httpStatus == null || Number.isInteger(item.httpStatus))
      if (!valido) invalidos.push(indice)
      return valido
    })
    if (invalidos.length) {
      console.warn(`Snapshot HTTP com registros inválidos nos índices ${invalidos.join(', ')}.`)
      if (!validos.length) throw new Error('Snapshot HTTP sem registros interpretáveis.')
      snapshotMisto = original
    }
    registros = ordenarEDeduplicar(validos.map(item => item.id === 'portal-servidor' && !item.urlChecada
      ? { ...item, id: 'portal-servidor-legado', urlChecada: servidorLegado }
      : item))
  } catch (erro) {
    if (erro.code !== 'ENOENT') {
      erroDeLeitura = new Error('Snapshot HTTP ilegível. Gravação bloqueada até corrigir o arquivo e reiniciar.')
      console.error(erroDeLeitura.message, erro.code ?? erro.name)
    }
  }

  let projecoes = projetar(registros)
  let fila = Promise.resolve()
  let pendentes = []

  return {
    leitura(id) {
      return projecoes.respostas.get(id) ?? projecoes.legadas.get(id)
    },
    ultimaTentativa(id) {
      return projecoes.tentativas.get(id) ?? null
    },
    registros(id) {
      return registros.filter(item => item.id === id)
    },
    historico(id) {
      return historicoRecente(registros.filter(item => item.id === id)).reverse()
    },
    salvar(tentativas) {
      const gravacao = fila.then(async () => {
        if (erroDeLeitura) throw erroDeLeitura
        // Uma falha de gravação mantém o lote para a próxima tentativa de escrita no processo.
        pendentes.push(...tentativas)
        const todos = ordenarEDeduplicar([...registros, ...pendentes])
        if (todos.length === registros.length) {
          pendentes = []
          return
        }
        const retidos = reterRegistros(todos, projetar(todos), idsMonitorados)
        await mkdir(pasta, { recursive: true })
        if (snapshotMisto) {
          // Conserva o arquivo original byte a byte antes de substituir o snapshot misto.
          const hash = createHash('sha256').update(snapshotMisto).digest('hex')
          const evidencia = new URL(`ultimas-checagens-inconsistente-${hash}.json`, pasta)
          await writeFile(temporario, snapshotMisto)
          await rename(temporario, evidencia)
          snapshotMisto = undefined
        }
        await writeFile(temporario, JSON.stringify(retidos, null, 2), 'utf8')
        await rename(temporario, arquivo)
        registros = retidos
        projecoes = projetar(retidos)
        pendentes = []
      })
      fila = gravacao.catch(() => {})
      return gravacao
    },
  }
}
