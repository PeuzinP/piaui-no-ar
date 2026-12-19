import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm, chmod } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { setTimeout as esperar } from 'node:timers/promises'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { once } from 'node:events'
import { Worker } from 'node:worker_threads'
import { abrirPersistencia } from './index.mjs'
import { normalizarObservacao } from './contratos.mjs'
import { classificarParaImportacao } from './preparar-legado.mjs'
import { VERSAO_SCHEMA } from './schema.mjs'
import { abrirChecagensHttp } from '../checagens-http.mjs'
import { agruparIncidentes } from '../incidentes.mjs'
import { agruparIncidentesJornada } from '../jornadas.mjs'

const hora = n => new Date(Date.UTC(2026, 11, 19, 12, n)).toISOString()
const http = (n, status = 200, id = 'govpi') => ({
  canal: 'pagina',
  registro: {
    schemaVersion: 2, attemptId: `rodada-${n}:${id}`, roundId: `rodada-${n}`, id,
    urlChecada: 'https://fixture.invalid/', checkedAt: hora(n), status: status === 200 ? 'online' : 'offline',
    httpStatus: status, outcome: status == null ? 'no_response' : 'http_response',
    errorCategory: status == null ? 'tls' : null, erroChecagem: status == null ? 'CERT_HAS_EXPIRED' : null,
    responseTimeMs: 25,
  },
})
const identidadeHttp = item => `http:${item.registro.attemptId}`
const filtro = { canal: 'pagina', servicoId: 'govpi' }
const codigo = code => ({ code })

async function fixture(t) {
  const pasta = await mkdtemp(join(tmpdir(), 'piaui-sqlite-'))
  const arquivo = join(pasta, 'observacoes.sqlite')
  const conexoes = []
  t.after(async () => {
    for (const conexao of conexoes) await conexao.encerrar().catch(() => conexao.abortar())
    await rm(pasta, { recursive: true, force: true })
  })
  return {
    pasta, arquivo,
    async abrir(opcoes = {}) {
      const conexao = await abrirPersistencia({ arquivo, ...opcoes })
      conexoes.push(conexao)
      return conexao
    },
  }
}

test('inicializa, registra versão e reabre banco com conteúdo preservado', async t => {
  const f = await fixture(t)
  const banco = await f.abrir()
  assert.deepEqual(banco.configuracao, {
    schemaVersion: VERSAO_SCHEMA, journalMode: 'wal', synchronous: 2, foreignKeys: true,
    busyTimeoutMs: 30, node: process.version, sqlite: process.versions.sqlite,
  })
  assert.deepEqual(await banco.consultarHttp('govpi'), { ultimaTentativa: null, ultimaResposta: null, leitura: null })
  await banco.publicar({ observacoes: [http(0)] })
  await banco.encerrar()
  const reaberto = await f.abrir()
  assert.deepEqual((await reaberto.consultarHttp('govpi')).ultimaResposta, http(0).registro)
  await reaberto.encerrar()
  const sql = new DatabaseSync(f.arquivo)
  try {
    assert.deepEqual(sql.prepare('SELECT versao FROM migracoes_schema').all().map(r => r.versao), [VERSAO_SCHEMA])
    assert.equal(sql.prepare("SELECT strict FROM pragma_table_list WHERE name='observacoes'").get().strict, 1)
    assert.equal(sql.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
    assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length, 0)
  } finally { sql.close() }
})

test('rejeita schema futuro e banco de outra aplicação sem sobrescrever conteúdo', async t => {
  const f = await fixture(t)
  const outro = new DatabaseSync(f.arquivo)
  outro.exec('CREATE TABLE estranho(valor TEXT); INSERT INTO estranho VALUES (\'preservado\')')
  outro.close()
  await assert.rejects(f.abrir(), codigo('BANCO_INCOMPATIVEL'))
  const confirmado = new DatabaseSync(f.arquivo)
  assert.equal(confirmado.prepare('SELECT valor FROM estranho').get().valor, 'preservado')
  confirmado.close()
  const arquivo = join(f.pasta, 'futuro.sqlite')
  const atual = await f.abrir({ arquivo })
  await atual.encerrar()
  const futuro = new DatabaseSync(arquivo)
  futuro.exec(`PRAGMA user_version = ${VERSAO_SCHEMA + 1}`)
  futuro.close()
  await assert.rejects(f.abrir({ arquivo }), codigo('SCHEMA_INCOMPATIVEL'))
})

function transicao(observacao, tipo = 'aberto', overrides = {}) {
  return {
    identidade: `transicao-${tipo}-${observacao.registro.attemptId}`,
    observacaoId: identidadeHttp(observacao), tipo, ocorridoEm: observacao.registro.checkedAt,
    incidente: { chave: `pagina-govpi-${hora(1)}`, canal: 'pagina', id: 'govpi',
      estado: tipo === 'recuperado' ? 'recuperado' : 'aberto', detectadoEm: hora(1) },
    ...overrides,
  }
}

test('publicação de observações e transições é atômica e rejeita FK de outro serviço', async t => {
  const f = await fixture(t)
  const banco = await f.abrir()
  const a = http(1, 503)
  const b = http(2, 503, 'fala-br')
  await assert.rejects(banco.publicar({ observacoes: [a, b], transicoes: [
    transicao(a), transicao(b, 'confirmado'),
  ] }), /FOREIGN KEY/)
  assert.deepEqual(await banco.listarObservacoes(filtro), [])
  assert.deepEqual(await banco.listarIncidentes(filtro), [])
  await banco.publicar({ observacoes: [a], transicoes: [transicao(a)] })
  assert.deepEqual(await banco.listarIncidentes(filtro), [transicao(a).incidente])
  assert.equal((await banco.listarTransicoes({ chave: transicao(a).incidente.chave })).length, 1)
  await assert.rejects(banco.publicar({ transicoes: [transicao(http(9, 503), 'confirmado')] }), /FOREIGN KEY/)
  assert.equal((await banco.listarTransicoes({ chave: transicao(a).incidente.chave })).length, 1)
})

test('idempotência, conflito de conteúdo e proveniência sem duplicação', async t => {
  const f = await fixture(t)
  const banco = await f.abrir()
  const a = http(1, 503)
  const origem = { fonte: 'fixture.json', sha256: 'a'.repeat(64), posicao: '0' }
  const lote = { observacoes: [{ ...a, origens: [origem] }], transicoes: [transicao(a)] }
  const primeira = await banco.publicar(lote)
  assert.equal(primeira.observacoes[0].resultado, 'inserido')
  assert.equal(primeira.transicoes[0].resultado, 'inserido')
  const repetida = await banco.publicar({
    ...lote, observacoes: [{ ...a, registro: Object.fromEntries(Object.entries(a.registro).reverse()), origens: [origem] }],
  })
  assert.equal(repetida.observacoes[0].resultado, 'duplicado')
  assert.equal(repetida.transicoes[0].resultado, 'duplicado')
  await assert.rejects(banco.publicar({ observacoes: [http(3), { ...a, registro: { ...a.registro, responseTimeMs: 99 } }] }), codigo('CONFLITO_IDENTIDADE'))
  await assert.rejects(banco.publicar({ observacoes: [{ ...http(3), origens: [origem] }] }), codigo('CONFLITO_IDENTIDADE'))
  await assert.rejects(banco.publicar({ transicoes: [transicao(a, 'aberto', { identidade: 'outra' })] }), codigo('CONFLITO_IDENTIDADE'))
  await assert.rejects(banco.publicar({ transicoes: [transicao(a, 'aberto', { ocorridoEm: hora(2) })] }), codigo('CONFLITO_IDENTIDADE'))
  assert.equal((await banco.listarObservacoes(filtro)).length, 1)
  await banco.encerrar()
  const sql = new DatabaseSync(f.arquivo)
  try { assert.equal(sql.prepare('SELECT count(*) AS n FROM origens_observacao').get().n, 1) }
  finally { sql.close() }
})

test('projeções HTTP mantêm semântica V1/V2.1 e não modificam arquivo legado', async t => {
  const f = await fixture(t)
  const legado = { id: 'govpi', status: 'online' }
  const arquivoLegado = join(f.pasta, 'ultimas-checagens.json')
  const registros = [legado, http(0).registro, http(1, null).registro, http(2, 503).registro, http(3, null).registro]
  const original = JSON.stringify(registros)
  await writeFile(arquivoLegado, original)
  const antigo = await abrirChecagensHttp(pathToFileURL(f.pasta + '/'), ['govpi'])
  const banco = await f.abrir()
  await banco.publicar({ observacoes: [{ canal: 'pagina', registro: legado }] })
  assert.deepEqual(await banco.consultarHttp('govpi'), { ultimaTentativa: legado, ultimaResposta: null, leitura: legado })
  await banco.publicar({ observacoes: [http(0), http(1, null), http(2, 503), http(3, null)] })
  const resultado = await banco.consultarHttp('govpi')
  assert.deepEqual(resultado.ultimaTentativa, antigo.ultimaTentativa('govpi'))
  assert.deepEqual(resultado.leitura, antigo.leitura('govpi'))
  assert.deepEqual(resultado.ultimaResposta, http(2, 503).registro)
  const leituras = (await banco.listarObservacoes(filtro)).reverse().map(item => item.registro)
  assert.deepEqual(agruparIncidentes(leituras), agruparIncidentes(antigo.registros('govpi')))
  assert.deepEqual(leituras[0], legado)
  assert.equal(await readFile(arquivoLegado, 'utf8'), original)
})

test('jornadas preservam relatório e transições do agrupador existente, inclusive replay tardio', async t => {
  const f = await fixture(t)
  const banco = await f.abrir()
  const falha = n => ({ id: 'govpi', executadoEm: hora(n), resultado: 'falha_servico', concluida: false,
    etapas: [{ nome: 'entrada', passou: false, http: 503 }], evidencia: { nome: 'entrada', http: 503 } })
  const sucesso = { id: 'govpi', executadoEm: hora(3), resultado: 'sucesso', concluida: true,
    etapas: [{ nome: 'entrada', passou: true }] }
  const dados = [falha(1), falha(2), sucesso]
  const entradas = dados.map(registro => ({ canal: 'jornada', registro }))
  const historico = join(f.pasta, 'jornada-publica-govpi.ndjson')
  const snapshot = join(f.pasta, 'jornada-publica-govpi.json')
  const bytesHistorico = dados.map(item => JSON.stringify(item)).join('\n') + '\n'
  const bytesSnapshot = JSON.stringify(sucesso)
  await writeFile(historico, bytesHistorico)
  await writeFile(snapshot, bytesSnapshot)
  const [aberto] = agruparIncidentesJornada('govpi', dados.slice(0, 2))
  const [recuperado] = agruparIncidentesJornada('govpi', dados)
  const abrir = { identidade: 'confirmada', observacaoId: normalizarObservacao(entradas[1]).identidade, tipo: 'confirmado', incidente: aberto }
  const recuperar = { identidade: 'recuperada', observacaoId: normalizarObservacao(entradas[2]).identidade, tipo: 'recuperado', incidente: recuperado }
  await banco.publicar({ observacoes: entradas, transicoes: [abrir, recuperar] })
  await banco.publicar({ transicoes: [abrir] })
  const consulta = { canal: 'jornada', servicoId: 'govpi' }
  assert.deepEqual(await banco.listarIncidentes(consulta), [recuperado])
  assert.deepEqual((await banco.listarObservacoes(consulta)).reverse().map(item => item.registro), dados)
  assert.deepEqual((await banco.listarTransicoes({ chave: aberto.chave })).map(item => item.tipo), ['recuperado', 'confirmado'])
  assert.equal(await readFile(historico, 'utf8'), bytesHistorico)
  assert.equal(await readFile(snapshot, 'utf8'), bytesSnapshot)
})

test('dois workers inicializam e escrevem concorrentemente no mesmo banco', async t => {
  const f = await fixture(t)
  const [a, b] = await Promise.all([f.abrir(), f.abrir()])
  await Promise.all([a.publicar({ observacoes: Array.from({ length: 20 }, (_, n) => http(n)) }),
    b.publicar({ observacoes: Array.from({ length: 20 }, (_, n) => http(n + 10)) })])
  const itens = await a.listarObservacoes(filtro)
  assert.equal(itens.length, 30)
  assert.equal(new Set(itens.map(item => item.identidade)).size, 30)
})

test('fila limitada, prazo em espera e comunicação assíncrona sob lock', async t => {
  const f = await fixture(t)
  const banco = await f.abrir({ maxPendentes: 2 })
  const lock = new DatabaseSync(f.arquivo)
  try {
    lock.exec('BEGIN IMMEDIATE')
    const inicio = performance.now()
    const ativo = banco.publicar({ observacoes: [http(1)] })
    const fila = assert.rejects(banco.publicar({ observacoes: [http(2)] }, { timeoutMs: 25 }), codigo('PRAZO_FILA'))
    await assert.rejects(banco.publicar({ observacoes: [http(3)] }), codigo('FILA_CHEIA'))
    await fila
    lock.exec('ROLLBACK')
    await ativo
    assert.ok(performance.now() - inicio < 1000)
    assert.equal((await banco.listarObservacoes(filtro)).length, 1)
  } finally { lock.close() }
})

test('prazo global com lock persistente e encerramento abortivo rejeitam operação e permitem reabrir', async t => {
  const f = await fixture(t)
  const banco = await f.abrir()
  const lock = new DatabaseSync(f.arquivo)
  try {
    lock.exec('BEGIN IMMEDIATE')
    const inicio = performance.now()
    await assert.rejects(banco.publicar({ observacoes: [http(1)] }, { timeoutMs: 75 }),
      erro => ['PRAZO_INDETERMINADO', 'PRAZO_EXCEDIDO'].includes(erro.code))
    assert.ok(performance.now() - inicio < 1000)
    const ativo = banco.publicar({ observacoes: [http(2)] })
    const falha = assert.rejects(ativo, erro => ['WORKER_ABORTADO', 'WORKER_INDISPONIVEL'].includes(erro.code))
    await banco.abortar()
    await falha
    lock.exec('ROLLBACK')
    await assert.rejects(banco.consultarHttp('govpi'), codigo('WORKER_INDISPONIVEL'))
  } finally { lock.close() }
  const reaberto = await f.abrir()
  assert.deepEqual(await reaberto.listarObservacoes(filtro), [])
  await reaberto.publicar({ observacoes: [http(1)] })
  assert.equal((await reaberto.listarObservacoes(filtro)).length, 1)
})

test('encerramento controlado drena a fila e rejeita novas admissões', async t => {
  const f = await fixture(t)
  const banco = await f.abrir()
  const p = banco.publicar({ observacoes: [http(5)] })
  const q = banco.publicar({ observacoes: [http(6)] })
  const fechar = banco.encerrar()
  await assert.rejects(banco.publicar({ observacoes: [http(7)] }), codigo('WORKER_INDISPONIVEL'))
  await Promise.all([p, q, fechar, banco.encerrar()])
  const reaberto = await f.abrir()
  assert.equal((await reaberto.listarObservacoes(filtro)).length, 2)
})

test('falhas de inicialização: caminho ausente, diretório e caminho relativo', async t => {
  const f = await fixture(t)
  await assert.rejects(abrirPersistencia({ arquivo: 'relativo.sqlite' }), TypeError)
  await assert.rejects(f.abrir({ arquivo: f.pasta }), /database|SQLite/i)
  await assert.rejects(f.abrir({ arquivo: join(f.pasta, 'ausente', 'db.sqlite') }), /database|SQLite/i)
  await assert.rejects(f.abrir({ timeoutInicialMs: 1 }), codigo('PRAZO_INICIAL'))
})

test('falha de permissão em diretório sem escrita (POSIX sem root)', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async t => {
  const f = await fixture(t)
  await chmod(f.pasta, 0o500)
  try { await assert.rejects(f.abrir(), /database|SQLite/i) }
  finally { await chmod(f.pasta, 0o700) }
})

test('mede escrita serial e event loop enquanto o worker aguarda contenção', async t => {
  const f = await fixture(t)
  const banco = await f.abrir()
  const histogram = monitorEventLoopDelay({ resolution: 5 })
  histogram.enable()
  const tempos = []
  try {
    await esperar(30)
    for (let i = 0; i < 150; i++) {
      const inicio = performance.now()
      await banco.publicar({ observacoes: [http(i)] })
      tempos.push(performance.now() - inicio)
      await esperar(2)
    }
    const lock = new DatabaseSync(f.arquivo)
    let timer
    const inicio = performance.now()
    try {
      lock.exec('BEGIN IMMEDIATE')
      timer = setTimeout(() => lock.exec('ROLLBACK'), 200)
      await banco.publicar({ observacoes: [http(151)] })
    } finally { clearTimeout(timer); lock.close() }
    const contencao = performance.now() - inicio
    await esperar(25)
    tempos.sort((a, b) => a - b)
    t.diagnostic(JSON.stringify({
      escritaP95Ms: +tempos[Math.ceil(tempos.length * .95) - 1].toFixed(3),
      contencaoMs: +contencao.toFixed(3),
      eventLoopP99Ms: +(histogram.percentile(99) / 1e6).toFixed(3),
      eventLoopMaxMs: +(histogram.max / 1e6).toFixed(3),
    }))
    assert.equal((await banco.listarObservacoes(filtro)).length, 151)
  } finally { histogram.disable() }
})

const jornadaFixture = (n, extra = {}) => ({
  canal: 'jornada',
  registro: { id: 'govpi', executadoEm: hora(n), concluida: true, resultado: 'sucesso',
    etapas: [{ nome: 'entrada', passou: true, http: 200 }], ...extra },
})

test('H1: identidade independente de ordem, posição, arquivo e retenção de fixtures', async t => {
  const f = await fixture(t)
  const banco = await f.abrir()
  const v1 = { canal: 'pagina', registro: { id: 'govpi', status: 'online', checkedAt: hora(1), httpStatus: 200 } }
  const distintaV1 = { ...v1, registro: { ...v1.registro, responseTimeMs: 10 } }
  const semTempo = { canal: 'pagina', registro: { id: 'govpi', status: 'online' } }
  const dados = [v1, distintaV1, semTempo, http(2), jornadaFixture(1), jornadaFixture(2)]
  const comOrigem = (item, i, sha256 = 'a'.repeat(64)) =>
    ({ ...item, origens: [{ fonte: 'fixture', sha256, posicao: String(i) }] })
  const a = classificarParaImportacao(dados.map((item, i) => comOrigem(item, i)))
  assert.equal(a.observacoes.length, 6)
  const ids = a.observacoes.map(item => item.identidade)
  assert.equal(new Set(ids).size, 6)
  const b = classificarParaImportacao([...dados].reverse().map((item, i) =>
    comOrigem({ ...item, registro: Object.fromEntries(Object.entries(item.registro).reverse()) }, i, 'b'.repeat(64))))
  assert.deepEqual(b.observacoes.map(item => item.identidade).sort(), [...ids].sort())
  await banco.publicar({ observacoes: a.observacoes })
  const repetidas = await banco.publicar({ observacoes: b.observacoes })
  assert.ok(repetidas.observacoes.every(item => item.resultado === 'duplicado'))
  const retidas = classificarParaImportacao([dados[5], dados[1]].map((item, i) => comOrigem(item, i, 'c'.repeat(64))))
  assert.deepEqual(retidas.observacoes.map(item => item.identidade), [ids[5], ids[1]])
  assert.ok((await banco.publicar({ observacoes: retidas.observacoes })).observacoes.every(item => item.resultado === 'duplicado'))
  assert.equal((await banco.listarObservacoes(filtro)).length, 4)
  assert.equal((await banco.listarObservacoes({ canal: 'jornada', servicoId: 'govpi' })).length, 2)
  await assert.rejects(banco.publicar({ observacoes: [{ ...v1, identidade: 'linha:0' }] }), codigo('REGISTRO_INVALIDO'))
  await assert.rejects(banco.publicar({ observacoes: [jornadaFixture(1, { duracaoMs: 7 })] }), codigo('CONFLITO_IDENTIDADE'))
  const conflitoJornada = classificarParaImportacao([jornadaFixture(1), jornadaFixture(1, { duracaoMs: 7 }), jornadaFixture(2)])
  assert.deepEqual(conflitoJornada.ocorrencias.map(item => item.estado), ['conflito', 'conflito', 'aceito'])
  assert.equal(conflitoJornada.observacoes.length, 1)
  const iguais = classificarParaImportacao([comOrigem(v1, 8), comOrigem(v1, 2)])
  assert.deepEqual(iguais.ocorrencias.map(item => item.estado), ['aceito', 'duplicado'])
  assert.equal(iguais.observacoes[0].origens.length, 2)
})

test('M1: classifica domínios inválidos antes de escrever e conserva atomicidade do lote', async t => {
  const f = await fixture(t)
  const banco = await f.abrir()
  const a = http(1)
  const casos = [
    { ...a, registro: { ...a.registro, status: 'desconhecido' } },
    { ...a, registro: { ...a.registro, httpStatus: 999 } },
    { ...a, registro: { ...a.registro, httpStatus: 200.5 } },
    { ...a, registro: { ...a.registro, outcome: 'talvez' } },
    { ...a, registro: { ...a.registro, status: 'offline' } },
    { ...a, registro: { ...a.registro, errorCategory: 'outro' } },
    { ...a, registro: { ...a.registro, responseTimeMs: -1 } },
    { ...a, registro: { ...a.registro, responseTimeMs: NaN } },
    { ...a, registro: { ...a.registro, checkedAt: '2026-02-30T10:00:00Z' } },
    jornadaFixture(1, { resultado: 'desconhecido' }),
    jornadaFixture(1, { concluida: 'sim' }),
    jornadaFixture(1, { duracaoMs: Infinity }),
    jornadaFixture(1, { etapas: [null] }),
    jornadaFixture(1, { etapas: [{ nome: 'entrada', passou: 'true', http: 200 }] }),
    jornadaFixture(1, { etapas: [{ nome: 'entrada', passou: true, http: 700 }] }),
  ]
  const classificacao = classificarParaImportacao(casos)
  assert.equal(classificacao.observacoes.length, 0)
  assert.ok(classificacao.ocorrencias.every(item => item.estado === 'invalido' && item.codigo === 'REGISTRO_INVALIDO'))
  for (const invalida of casos) {
    await assert.rejects(banco.publicar({ observacoes: [http(50), invalida] }), codigo('REGISTRO_INVALIDO'))
  }
  const transInvalida = transicao(a, 'aberto', { incidente: { ...transicao(a).incidente, falhasConsecutivas: -1 } })
  await assert.rejects(banco.publicar({ observacoes: [a], transicoes: [transInvalida] }), codigo('REGISTRO_INVALIDO'))
  await assert.rejects(banco.publicar({ observacoes: [{ ...a, registro: { ...a.registro, extra: new Map() } }] }), codigo('REGISTRO_INVALIDO'))
  assert.deepEqual(await banco.listarObservacoes(filtro), [])
  assert.deepEqual(await banco.listarIncidentes(filtro), [])
  await banco.publicar({ observacoes: [a] })
  assert.equal((await banco.listarObservacoes(filtro)).length, 1)
})

test('M2: preparação mantém primeira ocorrência histórica HTTP e projeção portal-servidor-legado', async t => {
  const f = await fixture(t)
  const banco = await f.abrir()
  const primeira = http(4, 503)
  const divergente = { ...primeira, registro: { ...primeira.registro, checkedAt: hora(1), responseTimeMs: 120 } }
  const portal = { canal: 'pagina', registro: { id: 'portal-servidor', status: 'offline', httpStatus: 503, checkedAt: hora(2) } }
  const portalAtual = http(8, 200, 'portal-servidor')
  const escassa = { canal: 'pagina', registro: { id: 'govpi', status: 'online' } }
  const entradas = [primeira, portal, escassa, divergente, http(6, null), primeira, portalAtual]
  const arquivo = join(f.pasta, 'ultimas-checagens.json')
  const original = JSON.stringify(entradas.map(item => item.registro))
  await writeFile(arquivo, original)
  const antigo = await abrirChecagensHttp(pathToFileURL(f.pasta + '/'), ['govpi', 'portal-servidor'])
  const preparo = classificarParaImportacao(entradas)
  assert.deepEqual(preparo.ocorrencias.map(item => item.estado),
    ['aceito', 'aceito', 'aceito', 'conflito', 'aceito', 'duplicado', 'aceito'])
  await banco.publicar({ observacoes: preparo.observacoes })
  for (const id of ['govpi', 'portal-servidor', 'portal-servidor-legado']) {
    const leitura = await banco.consultarHttp(id)
    assert.deepEqual(leitura.ultimaTentativa, antigo.ultimaTentativa(id))
    assert.deepEqual(leitura.leitura, antigo.leitura(id))
    const registros = (await banco.listarObservacoes({ canal: 'pagina', servicoId: id })).reverse().map(item => item.registro)
    assert.deepEqual(registros, antigo.registros(id))
  }
  await assert.rejects(banco.publicar({ observacoes: [divergente] }), codigo('CONFLITO_IDENTIDADE'))
  assert.equal(await readFile(arquivo, 'utf8'), original)
})

test('M2: primeira ocorrência incompatível mantém conflito explícito, data sem fuso não ganha horário', () => {
  const valida = http(1)
  const semFuso = { ...valida, registro: { ...valida.registro, checkedAt: '2026-12-19T12:01:00' } }
  const jornadaSemFuso = jornadaFixture(1, { executadoEm: '2026-12-19T12:01:00' })
  const comOffset = jornadaFixture(2, { executadoEm: '2026-12-19T09:02:00-03:00' })
  const resultado = classificarParaImportacao([semFuso, valida, jornadaSemFuso, comOffset])
  assert.deepEqual(resultado.ocorrencias.map(item => item.estado), ['invalido', 'conflito', 'invalido', 'aceito'])
  assert.match(resultado.ocorrencias[0].motivo, /fuso explícito/)
  assert.deepEqual(resultado.observacoes.map(item => item.registro), [comOffset.registro])
  const antigaInvalida = { ...valida, registro: { ...valida.registro, checkedAt: 123 } }
  const filtrada = classificarParaImportacao([antigaInvalida, valida])
  assert.deepEqual(filtrada.ocorrencias.map(item => item.estado), ['invalido', 'aceito'])
})

function contagensM5(db) {
  return ['observacoes', 'incidentes', 'transicoes_incidente'].map(tabela =>
    db.prepare(`SELECT count(*) AS n FROM ${tabela}`).get().n)
}

for (const fase of ['antes-commit', 'depois-commit']) {
  test(`M5: worker interrompido ${fase}, reabertura e retry atômico`, { timeout: 15000 }, async t => {
    const f = await fixture(t)
    const a = http(1, 503)
    const lote = { observacoes: [a], transicoes: [transicao(a)] }
    const sinal = new SharedArrayBuffer(4)
    const worker = new Worker(new URL('./fixtures/worker-falha.mjs', import.meta.url), {
      workerData: { arquivo: f.arquivo, prazoInicial: Date.now() + 10000,
        maxRetries: 20, busyTimeoutMs: 30, fase, sinal },
    })
    const mensagens = []
    worker.on('message', mensagem => mensagens.push(mensagem))
    const [pronto] = await once(worker, 'message')
    const comprometido = fase === 'depois-commit'
    let terminado = false
    try {
      assert.equal(pronto.tipo, 'pronto')
      const barreira = once(worker, 'message')
      worker.postMessage({ id: 1, metodo: 'publicar', argumento: lote, prazo: Date.now() + 10000 })
      assert.deepEqual((await barreira)[0], { tipo: 'barreira', fase })
      const observador = new DatabaseSync(f.arquivo)
      try {
        observador.exec('PRAGMA busy_timeout=0')
        assert.deepEqual(contagensM5(observador), Array(3).fill(Number(comprometido)))
        if (!comprometido) {
          assert.throws(() => observador.exec('BEGIN IMMEDIATE'), erro => (erro.errcode & 255) === 5)
        } else {
          observador.exec('BEGIN IMMEDIATE; ROLLBACK')
        }
      } finally { observador.close() }
      // A barreira prova o ponto transacional. O worker nunca retorna dela para o COMMIT/resposta.
      const saida = worker.terminate()
      Atomics.store(new Int32Array(sinal), 0, 1)
      Atomics.notify(new Int32Array(sinal), 0)
      await saida
      terminado = true
      assert.equal(mensagens.some(item => item.id === 1), false)
      const verificador = new DatabaseSync(f.arquivo)
      try {
        verificador.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE; ROLLBACK')
        assert.deepEqual(contagensM5(verificador), Array(3).fill(Number(comprometido)))
        assert.equal(verificador.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
        assert.equal(verificador.prepare('PRAGMA foreign_key_check').all().length, 0)
      } finally { verificador.close() }
      const banco = await f.abrir()
      const retry = await banco.publicar(lote)
      const esperado = comprometido ? 'duplicado' : 'inserido'
      assert.equal(retry.observacoes[0].resultado, esperado)
      assert.equal(retry.transicoes[0].resultado, esperado)
      const replay = await banco.publicar(lote)
      assert.equal(replay.observacoes[0].resultado, 'duplicado')
      assert.equal(replay.transicoes[0].resultado, 'duplicado')
      await banco.encerrar()
      const final = new DatabaseSync(f.arquivo)
      try { assert.deepEqual(contagensM5(final), [1, 1, 1]) } finally { final.close() }
    } finally {
      if (!terminado) {
        const saida = worker.terminate()
        Atomics.store(new Int32Array(sinal), 0, 1)
        Atomics.notify(new Int32Array(sinal), 0)
        await saida
      }
    }
  })
}
