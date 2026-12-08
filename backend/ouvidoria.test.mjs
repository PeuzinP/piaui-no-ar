import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { agruparIncidentes } from './incidentes.mjs'

const pasta = await mkdtemp(join(tmpdir(), 'piaui-ouvidoria-'))
process.env.PIAUI_DATA_DIR = pasta
const { agruparIncidentesJornada, incidenteSimulado } = await import('./jornadas.mjs')
const { gerarRascunho, encaminharRascunho, estadoRascunho } = await import('./ouvidoria.mjs')
after(() => rm(pasta, { recursive: true, force: true }))

const exemplo = incidenteSimulado(Date.parse('2026-12-08T13:00:00Z'))
const falha = exemplo.execucao
const antes = { ...falha, executadoEm: exemplo.detectadoEm }

test('exige duas observações distintas da mesma falha e deduplica por incidente', () => {
  const agrupar = registros => agruparIncidentesJornada('detran-cnh', registros)
  assert.deepEqual(agrupar([antes, antes]), [])
  assert.deepEqual(agrupar([antes, { ...falha, resultado: 'bloqueio_monitor' }]), [])
  assert.deepEqual(agrupar([antes, { ...falha, evidencia: { ...falha.evidencia, codigoErro: 'OUTRO' } }]), [])
  const [incidente] = agrupar([antes, falha, falha])
  assert.equal(incidente.falhasConsecutivas, 2)
  assert.equal(incidente.estado, 'aberto')
  assert.equal(agrupar([antes, falha, { ...falha, executadoEm: '2026-12-08T13:30:00Z' }])[0].chave, incidente.chave)
  const [recuperado] = agrupar([antes, falha, { resultado: 'sucesso', executadoEm: '2026-12-08T14:00:00Z' }])
  assert.equal(recuperado.estado, 'recuperado')
  assert.equal(recuperado.chave, incidente.chave)
})

test('gera o texto identificando a demonstração de CNH', () => {
  const rascunho = gerarRascunho(exemplo)
  assert.equal(rascunho.destinatario, 'ouvidoria@detran.pi.gov.br')
  for (const termo of ['SIMULAÇÃO LOCAL', 'observatório independente', 'URL pública', 'Renovação de CNH',
    'Primeira observação', 'Confirmação', 'Etapa afetada', 'Impacto observado', 'ERR_CERT_DATE_INVALID',
    'Passos para reproduzir', 'horário do Piauí']) {
    assert.ok(rascunho.texto.includes(termo), termo)
  }
})

test('envio requer ativação e aprovação e o transporte simulado recebe apenas uma cópia', async () => {
  const [incidente] = agruparIncidentesJornada('detran-cnh', [antes, falha])
  const rascunho = gerarRascunho(incidente)
  const recebidos = []
  const transporte = async registro => { recebidos.push(registro) }
  assert.deepEqual(await estadoRascunho(rascunho), { estado: 'rascunho_disponivel' })
  await assert.rejects(encaminharRascunho(rascunho, { transporte }), /desativado/)
  await assert.rejects(encaminharRascunho(rascunho, { habilitado: true, transporte }), /aprovação/)
  assert.equal(recebidos.length, 0)

  const opcoes = { habilitado: true, aprovado: rascunho.id, transporte }
  const resultados = await Promise.allSettled([
    encaminharRascunho(rascunho, opcoes), encaminharRascunho(rascunho, opcoes),
  ])
  assert.equal(resultados.filter(item => item.status === 'fulfilled').length, 1)
  assert.deepEqual(recebidos, [rascunho])
  assert.equal((await estadoRascunho(rascunho)).estado, 'entregue_ao_transporte')
})

test('checagem de página confirma códigos iguais sem confirmar restrição de acesso', () => {
  const pagina = (checkedAt, httpStatus) => ({ checkedAt, httpStatus, status: 'offline' })
  assert.equal(agruparIncidentes([pagina(antes.executadoEm, 503), pagina(falha.executadoEm, 502)])[0].confirmadoEm, undefined)
  assert.equal(agruparIncidentes([pagina(antes.executadoEm, 403), pagina(falha.executadoEm, 403)])[0].confirmadoEm, undefined)
  assert.equal(agruparIncidentes([pagina(antes.executadoEm, 503), pagina(falha.executadoEm, 503)])[0].confirmadoEm, falha.executadoEm)
})
