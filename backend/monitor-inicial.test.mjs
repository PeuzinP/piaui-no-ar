import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, readdir, rm, rmdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { abrirChecagensHttp } from './checagens-http.mjs'

const ids = ['govpi', 'piaui-saude-digital', 'detran-cnh', 'detran-veiculos', 'sefaz-ipva',
  'portal-servidor', 'govpi-empresas', 'transparencia', 'diario-oficial', 'fala-br']

const rotaChecagem = '/api/services/check'
const urlGovpi = 'https://pidigital.pi.gov.br/'
const urlDiario = 'https://www.diario.pi.gov.br/'

async function pastaDeTeste(t) {
  const pasta = await mkdtemp(join(tmpdir(), 'piaui-monitor-http-'))
  t.after(() => rm(pasta, { recursive: true, force: true }))
  return pasta
}

async function iniciar(t, { pasta, registros, jornada, aoIniciar = true, rodadas = [] } = {}) {
  pasta ??= await pastaDeTeste(t)
  const arquivo = join(pasta, 'ultimas-checagens.json')
  if (registros) await writeFile(arquivo, JSON.stringify(registros))
  if (jornada) {
    await writeFile(join(pasta, 'jornada-publica-govpi.json'), JSON.stringify(jornada))
  }

  const simulacao = `
    import assert from 'node:assert/strict'
    import { setTimeout } from 'node:timers/promises'
    const rodadas = ${JSON.stringify(rodadas)}
    const tentativas = new Map()
    const agendar = globalThis.setInterval
    globalThis.setInterval = (callback, intervalo, ...args) => {
      assert.ok(![60_000, 900_000].includes(intervalo), 'Monitor periódico agendado durante teste')
      return agendar(callback, intervalo, ...args)
    }
    globalThis.fetch = async url => {
      const indice = tentativas.get(url) ?? 0
      tentativas.set(url, indice + 1)
      const rodada = rodadas[indice]
      const resultado = rodada?.[url] ?? rodada?.padrao ?? (url === '${urlDiario}' ? 503 : 200)
      await setTimeout(150)
      if (typeof resultado === 'number') return new Response('Fixture local', { status: resultado })
      if (resultado === 'timeout') throw new DOMException('Prazo simulado', 'TimeoutError')
      if (resultado === 'desconhecido') {
        throw new TypeError('mensagem privada simulada', { cause: { code: 'TOKEN_PRIVADO_SIMULADO' } })
      }
      throw new TypeError('Rede simulada', { cause: { code: resultado } })
    }
  `
  const processo = spawn(process.execPath, [
    `--import=data:text/javascript,${encodeURIComponent(simulacao)}`,
    'server.js',
  ], {
    cwd: new URL('./', import.meta.url),
    env: {
      ...process.env, PORT: '0', PIAUI_DATA_DIR: pasta, GITHUB_ACTIONS_OFFLINE: '1',
      MONITOR_AO_INICIAR: aoIniciar ? '1' : '0', MONITOR_PERIODICO: '0',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const encerrado = once(processo, 'close')
  const parar = async () => {
    processo.kill()
    await encerrado
  }
  t.after(parar)
  let stderr = ''
  processo.stderr.setEncoding('utf8').on('data', trecho => { stderr += trecho })
  const saida = createInterface({ input: processo.stdout })
  const [linha] = await Promise.race([
    once(saida, 'line'),
    encerrado.then(([codigo]) => { throw new Error(`Servidor encerrou com código ${codigo}\n${stderr}`) }),
  ])
  const porta = linha.match(/porta (\d+)$/)?.[1]
  assert.ok(porta, linha)
  const requisitar = (rota, metodo = 'GET') => fetch(`http://127.0.0.1:${porta}${rota}`, { method: metodo })
  const consultar = async (rota, metodo = 'GET') => {
    const resposta = await requisitar(rota, metodo)
    assert.equal(resposta.status, 200, stderr)
    return resposta.json()
  }
  return { consultar, requisitar, arquivo, pasta, parar, avisos: () => stderr }
}

function leitura(id, checkedAt) {
  return { id, checkedAt, status: 'online', httpStatus: 200, responseTimeMs: 26,
    ...(id === 'portal-servidor' && { urlChecada: 'https://pidigital.pi.gov.br/app/app-perfil-servidor' }),
  }
}

test('inicia com histórico ausente e grava resultados sem acionamento manual', { timeout: 10_000 }, async t => {
  const { consultar, arquivo } = await iniciar(t)
  const limite = Date.now() + 5000
  let servicos
  do {
    servicos = await consultar('/api/services')
    if (servicos.every(servico => servico.checkedAt)) break
    await new Promise(resolve => setTimeout(resolve, 40))
  } while (Date.now() < limite)
  assert.equal(servicos.filter(servico => servico.checkedAt).length, ids.length)
  const persistidos = JSON.parse(await readFile(arquivo, 'utf8'))
  assert.equal(persistidos.length, ids.length)
  assert.equal(new Set(persistidos.map(item => item.roundId)).size, 1)
  for (const item of persistidos) {
    assert.equal(item.schemaVersion, 2)
    assert.equal(item.attemptId, `${item.roundId}:${item.id}`)
    assert.ok(Number.isFinite(Date.parse(item.checkedAt)))
    assert.ok(Number.isFinite(item.responseTimeMs) && item.responseTimeMs >= 0)
    assert.equal(item.outcome, 'http_response')
    assert.equal(item.httpStatus, item.id === 'diario-oficial' ? 503 : 200)
    assert.equal(item.errorCategory, null)
    assert.equal(item.erroChecagem, null)
  }
})

test('inicia com histórico antigo, preserva a última leitura se a rede falhar e compartilha a rodada',
  { timeout: 10_000 }, async t => {
    const antiga = new Date(Date.now() - 120 * 60_000).toISOString()
    const executadoEm = new Date().toISOString()
    const registros = ids.map(id => leitura(id, antiga))
    const { consultar, arquivo } = await iniciar(t, {
      registros, rodadas: [{ [urlGovpi]: 'ECONNRESET' }],
      jornada: { id: 'govpi', executadoEm, concluida: true, etapas: [{ nome: 'Abrir ficha', passou: true }] },
    })
    const [primeira, segunda] = await Promise.all([
      consultar(rotaChecagem, 'POST'), consultar(rotaChecagem, 'POST'),
    ])
    assert.deepEqual(primeira, segunda)
    const servicos = await consultar('/api/services')
    const govpi = servicos.find(({ id }) => id === 'govpi')
    assert.equal(govpi.checkedAt, antiga)
    assert.equal(govpi.status, 'online')
    assert.equal(govpi.falhaAtualizacao.codigo, 'ECONNRESET')
    assert.equal(govpi.ultimaTentativa.errorCategory, 'transport')
    assert.ok(Date.parse(govpi.falhaAtualizacao.tentadoEm) > Date.parse(antiga))
    const diario = servicos.find(({ id }) => id === 'diario-oficial')
    assert.ok(Date.parse(diario.checkedAt) > Date.parse(antiga))
    assert.equal(diario.httpStatus, 503)
    assert.equal((await consultar('/api/jornadas-publicas/govpi')).executadoEm, executadoEm)
    assert.deepEqual((await consultar('/api/services/diario-oficial/history')).checagens.map(item => item.checkedAt),
      [diario.checkedAt, antiga])
    const persistidos = JSON.parse(await readFile(arquivo, 'utf8'))
    assert.equal(persistidos.length, 20)
    assert.deepEqual(persistidos.filter(({ id }) => id === 'govpi'), [leitura('govpi', antiga), govpi.ultimaTentativa])
  })

test('inicia com checagens recentes e conserva os horários existentes', { timeout: 10_000 }, async t => {
  const recente = new Date(Date.now() - 60_000).toISOString()
  const registros = ids.map(id => leitura(id, recente))
  const { consultar, arquivo } = await iniciar(t, { registros })
  await new Promise(resolve => setTimeout(resolve, 600))
  const servicos = await consultar('/api/services')
  assert.ok(servicos.every(item => item.checkedAt === recente))
  assert.deepEqual(JSON.parse(await readFile(arquivo, 'utf8')), registros)
})

test('grava uma rodada inteira sem HTTP, restaura as tentativas e preserva a evidência após um 200',
  { timeout: 10_000 }, async t => {
    const antiga = new Date(Date.now() - 48 * 60 * 60_000).toISOString()
    const respostaAntiga = leitura('govpi', antiga)
    const primeira = await iniciar(t, {
      aoIniciar: false,
      registros: [respostaAntiga],
      rodadas: [{
        [urlGovpi]: 'ENOTFOUND',
        'https://portal.pi.gov.br/detran/servicos-de-cnh/': 'CERT_HAS_EXPIRED',
        'https://portal.pi.gov.br/detran/': 'desconhecido',
        padrao: 'timeout',
      }],
    })
    const rodada = await primeira.consultar(rotaChecagem, 'POST')
    assert.equal(rodada.length, ids.length)
    assert.equal(new Set(rodada.map(item => item.attemptId)).size, ids.length)
    assert.ok(rodada.every(item => item.outcome === 'no_response' && item.httpStatus === null))
    const conteudo = await readFile(primeira.arquivo, 'utf8')
    assert.doesNotMatch(conteudo, /mensagem privada|TOKEN_PRIVADO/)
    const gravados = JSON.parse(conteudo)
    for (const tentativa of rodada) {
      assert.deepEqual(gravados.find(item => item.attemptId === tentativa.attemptId), tentativa)
    }
    const esperados = [
      ['govpi', 'dns', 'ENOTFOUND'], ['detran-cnh', 'tls', 'CERT_HAS_EXPIRED'],
      ['diario-oficial', 'timeout', 'TimeoutError'], ['detran-veiculos', 'unknown', null],
    ]
    await primeira.parar()

    const { consultar } = await iniciar(t, { pasta: primeira.pasta, aoIniciar: false })
    const servicos = await consultar('/api/services')
    for (const [id, errorCategory, codigo] of esperados) {
      const servico = servicos.find(item => item.id === id)
      assert.equal(servico.ultimaTentativa.errorCategory, errorCategory)
      assert.deepEqual(servico.ultimaTentativa, rodada.find(item => item.id === id))
      assert.deepEqual(servico.falhaAtualizacao, { tentadoEm: servico.ultimaTentativa.checkedAt, codigo })
      const historico = await consultar(`/api/services/${id}/history`)
      assert.equal(historico.total, 1)
      assert.deepEqual(historico.checagens, [servico.ultimaTentativa])
      assert.deepEqual(historico.incidentes, [])
    }
    const govpi = servicos.find(item => item.id === 'govpi')
    assert.equal(govpi.checkedAt, antiga)
    assert.equal(govpi.httpStatus, 200)
    const cnh = servicos.find(item => item.id === 'detran-cnh')
    assert.equal(cnh.checkedAt, undefined)
    assert.equal(cnh.status, 'not_checked')

    const novaRodada = await consultar(rotaChecagem, 'POST')
    const resposta = novaRodada.find(item => item.id === 'govpi')
    const atualizado = (await consultar('/api/services')).find(item => item.id === 'govpi')
    assert.equal(atualizado.checkedAt, resposta.checkedAt)
    assert.equal(atualizado.falhaAtualizacao, null)
    assert.deepEqual(atualizado.ultimaTentativa, resposta)
    assert.deepEqual((await consultar('/api/services/govpi/history')).checagens,
      [resposta, govpi.ultimaTentativa])
  })

test('leitura V1 preserva campos ausentes e a distinção do Portal do Servidor legado',
  { timeout: 10_000 }, async t => {
    const semMetadados = { id: 'govpi', status: 'online' }
    const portal = { id: 'portal-servidor', status: 'offline', httpStatus: 503, checkedAt: new Date().toISOString() }
    const { consultar } = await iniciar(t, { aoIniciar: false, registros: [semMetadados, portal] })
    const servicos = await consultar('/api/services')
    assert.deepEqual(servicos.find(item => item.id === 'govpi').ultimaTentativa, semMetadados)
    const atual = servicos.find(item => item.id === 'portal-servidor')
    assert.equal(atual.status, 'not_checked')
    assert.equal(atual.ultimaTentativa, null)
    assert.equal((await consultar('/api/services/portal-servidor/history')).total, 0)
  })

test('snapshot misto conserva leituras válidas no reinício e arquiva a evidência original antes de gravar',
  { timeout: 10_000 }, async t => {
    const pasta = await pastaDeTeste(t)
    const arquivo = join(pasta, 'ultimas-checagens.json')
    const v1 = leitura('govpi', new Date(Date.now() - 120_000).toISOString())
    const v2 = { ...leitura('govpi', new Date(Date.now() - 60_000).toISOString()),
      schemaVersion: 2, attemptId: 'fixture:govpi', roundId: 'fixture', outcome: 'http_response' }
    const semId = { checkedAt: v1.checkedAt, status: 'offline', nota: 'evidência sem id' }
    const original = Buffer.from(JSON.stringify([v1, null, semId, v2], null, 4) + '\r\n')
    await writeFile(arquivo, original)
    const primeira = await iniciar(t, { pasta, aoIniciar: false })
    assert.deepEqual((await primeira.consultar('/api/services/govpi/history')).checagens, [v2, v1])
    assert.match(primeira.avisos(), /índices 1, 2/)
    await primeira.parar()

    const segunda = await iniciar(t, { pasta, aoIniciar: false })
    assert.deepEqual(await readFile(arquivo), original)
    const rodada = await segunda.consultar(rotaChecagem, 'POST')
    const resposta = rodada.find(item => item.id === 'govpi')
    const evidencias = (await readdir(pasta)).filter(nome => nome.startsWith('ultimas-checagens-inconsistente-'))
    assert.equal(evidencias.length, 1)
    assert.deepEqual(await readFile(join(pasta, evidencias[0])), original)
    await segunda.parar()

    const terceira = await iniciar(t, { pasta, aoIniciar: false })
    assert.deepEqual((await terceira.consultar('/api/services/govpi/history')).checagens, [resposta, v2, v1])
    assert.doesNotMatch(terceira.avisos(), /registros inválidos/)
  })

test('snapshot sem leitura segura bloqueia novas gravações e preserva os bytes originais',
  { timeout: 10_000 }, async t => {
    for (const original of ['[{"id":"govpi"},', '{"id":"govpi"}', '[null,{"status":"offline"}]']) {
      const pasta = await pastaDeTeste(t)
      const arquivo = join(pasta, 'ultimas-checagens.json')
      await writeFile(arquivo, original)
      const { consultar, requisitar, parar, avisos } = await iniciar(t, { pasta, aoIniciar: false })
      assert.deepEqual((await consultar('/api/services/govpi/history')).checagens, [])
      assert.match(avisos(), /Gravação bloqueada/)
      const resposta = await requisitar(rotaChecagem, 'POST')
      assert.equal(resposta.status, 500)
      await resposta.json()
      assert.equal(await readFile(arquivo, 'utf8'), original)
      assert.deepEqual(await readdir(pasta), ['ultimas-checagens.json'])
      await parar()
    }
  })

test('falha TLS V1 preserva o horário do 200, aparece na API e cessa após nova resposta',
  { timeout: 10_000 }, async t => {
    const ok = leitura('govpi', new Date(Date.now() - 180_000).toISOString())
    const tls = [120_000, 60_000].map(idade => ({
      ...leitura('govpi', new Date(Date.now() - idade).toISOString()),
      status: 'offline', httpStatus: null, erroChecagem: 'CERT_HAS_EXPIRED',
    }))
    const { consultar } = await iniciar(t, { registros: [ok, ...tls], aoIniciar: false })
    const govpi = async () => (await consultar('/api/services')).find(item => item.id === 'govpi')
    const anterior = await govpi()
    assert.equal(anterior.checkedAt, ok.checkedAt)
    assert.equal(anterior.httpStatus, 200)
    assert.deepEqual(anterior.ultimaTentativa, tls[1])
    assert.deepEqual(anterior.falhaAtualizacao, { tentadoEm: tls[1].checkedAt, codigo: 'CERT_HAS_EXPIRED' })
    const historico = () => consultar('/api/services/govpi/history')
    assert.deepEqual((await historico()).checagens, [tls[1], tls[0], ok])
    assert.deepEqual((await historico()).incidentes, [])
    const { incidentes } = await consultar('/api/incidentes/abertos')
    assert.ok(!incidentes.some(item => item.id === 'govpi'))

    const rodada = await consultar(rotaChecagem, 'POST')
    const resposta = rodada.find(item => item.id === 'govpi')
    const atualizado = await govpi()
    assert.equal(atualizado.checkedAt, resposta.checkedAt)
    assert.equal(atualizado.falhaAtualizacao, null)
    assert.deepEqual((await historico()).checagens, [resposta, tls[1], tls[0], ok])
  })

test('deduplica por identidade em gravações concorrentes e após reabrir o arquivo', async t => {
  const pasta = await pastaDeTeste(t)
  const url = pathToFileURL(`${pasta}/`)
  const arquivo = join(pasta, 'ultimas-checagens.json')
  const id = 'govpi'
  const tentativa = {
    ...leitura(id, new Date().toISOString()), schemaVersion: 2,
    attemptId: 'rodada-fixture:govpi', roundId: 'rodada-fixture', outcome: 'http_response',
  }
  const outraTentativa = { ...tentativa, attemptId: 'outra-rodada:govpi', roundId: 'outra-rodada' }
  const armazenamento = await abrirChecagensHttp(url, [id])
  await Promise.all([armazenamento.salvar([tentativa, tentativa]), armazenamento.salvar([tentativa])])
  const reaberto = await abrirChecagensHttp(url, [id])
  await reaberto.salvar([{ ...tentativa, httpStatus: 503 }])
  assert.deepEqual(reaberto.historico(id), [tentativa])
  await reaberto.salvar([outraTentativa])
  assert.deepEqual(JSON.parse(await readFile(arquivo, 'utf8')), [tentativa, outraTentativa])
})

test('sinaliza erro de gravação, mantém o snapshot válido e publica o lote pendente na próxima escrita',
  { timeout: 10_000 }, async t => {
    const antiga = leitura('govpi', new Date(Date.now() - 60_000).toISOString())
    const { consultar, requisitar, arquivo, pasta } = await iniciar(t, {
      aoIniciar: false, registros: [antiga], rodadas: [{ [urlGovpi]: 'ENOTFOUND' }],
    })
    const temporario = join(pasta, 'ultimas-checagens.tmp')
    await mkdir(temporario)
    const antes = await readFile(arquivo, 'utf8')
    const falha = await requisitar(rotaChecagem, 'POST')
    assert.equal(falha.status, 500)
    assert.deepEqual(await falha.json(), { error: 'Não foi possível salvar as checagens.' })
    assert.equal(await readFile(arquivo, 'utf8'), antes)
    const catalogo = (await consultar('/api/services')).find(item => item.id === 'govpi')
    assert.deepEqual(catalogo.ultimaTentativa, antiga)
    assert.deepEqual((await consultar('/api/services/govpi/history')).checagens, [antiga])

    await rmdir(temporario)
    const rodada = await consultar(rotaChecagem, 'POST')
    const [recuperacao, pendente, original] = (await consultar('/api/services/govpi/history')).checagens
    assert.deepEqual(recuperacao, rodada.find(item => item.id === 'govpi'))
    assert.equal(pendente.errorCategory, 'dns')
    assert.deepEqual(original, antiga)
    assert.equal(JSON.parse(await readFile(arquivo, 'utf8')).length, 21)
  })

test('falhas de coleta ficam no histórico sem abrir, confirmar ou prolongar incidentes HTTP',
  { timeout: 10_000 }, async t => {
    const horaAnterior = new Date(Date.now() - 72 * 60 * 60_000).toISOString()
    const abertura = new Date(Date.now() - 48 * 60 * 60_000).toISOString()
    const registros = [leitura('govpi', horaAnterior),
      { ...leitura('govpi', abertura), status: 'offline', httpStatus: 503 }]
    const falhaCnh = { 'https://portal.pi.gov.br/detran/servicos-de-cnh/': 'CERT_HAS_EXPIRED' }
    const { consultar } = await iniciar(t, {
      aoIniciar: false, registros,
      rodadas: [{ ...falhaCnh, [urlGovpi]: 'CERT_HAS_EXPIRED' }, { [urlGovpi]: 503 },
        { ...falhaCnh, [urlGovpi]: 'CERT_HAS_EXPIRED' }, { [urlGovpi]: 200 }],
    })
    const rodada = () => consultar(rotaChecagem, 'POST')
    const fila = () => consultar('/api/incidentes/abertos')
    const atual = async () => (await fila()).incidentes.find(item => item.id === 'govpi')
    await rodada()
    const antigo = await atual()
    assert.equal(antigo.ultimaFalhaEm, abertura)
    assert.equal(antigo.ultimoSucessoEm, horaAnterior)
    assert.equal(antigo.atual, false)
    assert.equal(antigo.confirmadoEm, undefined)

    const confirmacao = (await rodada()).find(item => item.id === 'govpi')
    const confirmado = await atual()
    assert.equal(confirmado.detectadoEm, abertura)
    assert.equal(confirmado.confirmadoEm, confirmacao.checkedAt)
    assert.equal(confirmado.falhasConsecutivas, 2)
    await rodada()
    assert.deepEqual(await atual(), confirmado)
    const historicoCnh = await consultar('/api/services/detran-cnh/history')
    assert.equal(historicoCnh.checagens.filter(item => item.errorCategory === 'tls').length, 2)
    assert.deepEqual(historicoCnh.incidentes, [])
    assert.ok(!(await fila()).incidentes.some(item => item.id === 'detran-cnh'))

    const sucesso = (await rodada()).find(item => item.id === 'govpi')
    assert.equal(await atual(), undefined)
    const historico = await consultar('/api/services/govpi/history')
    assert.deepEqual(historico.checagens.map(item => item.httpStatus), [200, null, 503, null])
    assert.equal(historico.incidentes[0].estado, 'recuperado')
    assert.equal(historico.incidentes[0].recuperadoEm, sucesso.checkedAt)
    assert.equal(historico.incidentes[0].falhasConsecutivas, 1)
  })
