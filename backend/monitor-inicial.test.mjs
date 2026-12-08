import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'

const ids = ['govpi', 'piaui-saude-digital', 'detran-cnh', 'detran-veiculos', 'sefaz-ipva',
  'portal-servidor', 'govpi-empresas', 'transparencia', 'diario-oficial', 'fala-br']

async function iniciar(t, { registros, jornada, falharGovpi = false } = {}) {
  const pasta = await mkdtemp(join(tmpdir(), 'piaui-monitor-inicial-'))
  const arquivo = join(pasta, 'ultimas-checagens.json')
  if (registros) await writeFile(arquivo, JSON.stringify(registros))
  if (jornada) {
    await writeFile(join(pasta, 'jornada-publica-govpi.json'), JSON.stringify(jornada))
  }

  const simulacao = `
    import { setTimeout } from 'node:timers/promises'
    globalThis.fetch = async url => {
      const host = new URL(url).hostname
      await setTimeout(400)
      if (${falharGovpi} && url === 'https://pidigital.pi.gov.br/') {
        throw new TypeError('Rede simulada', { cause: { code: 'ECONNRESET' } })
      }
      return new Response('Resposta simulada', { status: host === 'www.diario.pi.gov.br' ? 503 : 200 })
    }
  `
  const processo = spawn(process.execPath, [
    `--import=data:text/javascript,${encodeURIComponent(simulacao)}`,
    'server.js',
  ], {
    cwd: new URL('./', import.meta.url),
    env: { ...process.env, PORT: '0', PIAUI_DATA_DIR: pasta, MONITOR_AO_INICIAR: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const encerrado = once(processo, 'close')
  t.after(async () => {
    processo.kill()
    await encerrado
    await rm(pasta, { recursive: true, force: true })
  })
  const saida = createInterface({ input: processo.stdout })
  const [linha] = await Promise.race([
    once(saida, 'line'),
    encerrado.then(([codigo]) => { throw new Error(`Servidor encerrou com código ${codigo}`) }),
  ])
  const porta = linha.match(/porta (\d+)$/)?.[1]
  assert.ok(porta, linha)
  const consultar = async (rota, metodo = 'GET') => {
    const resposta = await fetch(`http://127.0.0.1:${porta}${rota}`, { method: metodo })
    assert.equal(resposta.status, 200)
    return resposta.json()
  }
  return { consultar, arquivo }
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
  assert.equal(JSON.parse(await readFile(arquivo, 'utf8')).length, ids.length)
})

test('inicia com histórico antigo, preserva a última leitura se a rede falhar e compartilha a rodada',
  { timeout: 10_000 }, async t => {
    const antiga = new Date(Date.now() - 120 * 60_000).toISOString()
    const executadoEm = new Date().toISOString()
    const registros = ids.map(id => leitura(id, antiga))
    const { consultar, arquivo } = await iniciar(t, {
      registros, falharGovpi: true,
      jornada: { id: 'govpi', executadoEm, concluida: true, etapas: [{ nome: 'Abrir ficha', passou: true }] },
    })
    const [primeira, segunda] = await Promise.all([
      consultar('/api/services/check', 'POST'), consultar('/api/services/check', 'POST'),
    ])
    assert.deepEqual(primeira, segunda)
    const servicos = await consultar('/api/services')
    const govpi = servicos.find(({ id }) => id === 'govpi')
    assert.equal(govpi.checkedAt, antiga)
    assert.equal(govpi.status, 'online')
    assert.equal(govpi.falhaAtualizacao.codigo, 'ECONNRESET')
    assert.ok(Date.parse(govpi.falhaAtualizacao.tentadoEm) > Date.parse(antiga))
    const diario = servicos.find(({ id }) => id === 'diario-oficial')
    assert.ok(Date.parse(diario.checkedAt) > Date.parse(antiga))
    assert.equal(diario.httpStatus, 503)
    assert.equal((await consultar('/api/jornadas-publicas/govpi')).executadoEm, executadoEm)
    assert.deepEqual((await consultar('/api/services/diario-oficial/history')).checagens.map(item => item.checkedAt),
      [diario.checkedAt, antiga])
    const persistidos = JSON.parse(await readFile(arquivo, 'utf8'))
    assert.equal(persistidos.length, 19)
    assert.deepEqual(persistidos.filter(({ id }) => id === 'govpi'), [leitura('govpi', antiga)])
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
