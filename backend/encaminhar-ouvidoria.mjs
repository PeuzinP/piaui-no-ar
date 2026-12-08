import { criarTransporteLocal, encaminharRascunho } from './ouvidoria.mjs'

try {
  const [id, aprovar, confirmacao] = process.argv.slice(2)
  if (process.env.OUVIDORIA_ENVIO !== '1') throw new Error('Envio desativado.')
  if (!/^(pagina|jornada)-[a-z-]+-\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(id) ||
      aprovar !== '--aprovar' || confirmacao !== id) {
    throw new Error('Informe a chave do incidente e repita a mesma chave após --aprovar.')
  }
  const porta = Number(process.env.PORT ?? 3000)
  const resposta = await fetch(`http://127.0.0.1:${porta}/api/incidentes/abertos`, {
    signal: AbortSignal.timeout(10_000), redirect: 'error',
  })
  if (!resposta.ok) throw new Error('Não foi possível consultar a fila local de incidentes.')
  const { incidentes } = await resposta.json()
  const incidente = incidentes.find(item => item.chave === id && item.atual && !item.simulado)
  if (!incidente?.ouvidoria || incidente.ouvidoria.id !== id ||
      incidente.ouvidoria.estado !== 'rascunho_disponivel') {
    throw new Error('O incidente precisa estar atual, confirmado e com rascunho disponível.')
  }
  const { estado } = await encaminharRascunho(incidente.ouvidoria, {
    aprovado: confirmacao, habilitado: true,
    transporte: criarTransporteLocal(process.env.OUVIDORIA_SENDMAIL),
  })
  console.log(estado)
} catch (erro) {
  console.error(erro.message)
  process.exitCode = 1
}
