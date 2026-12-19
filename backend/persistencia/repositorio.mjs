import { erroPersistencia, normalizarObservacao, normalizarTransicao, texto } from './contratos.mjs'

function transacao(db, modo, conferirPrazo, executar) {
  db.exec(modo)
  try {
    const resultado = executar()
    conferirPrazo()
    db.exec('COMMIT')
    return resultado
  } catch (erro) {
    try { db.exec('ROLLBACK') } catch { /* SQLite pode já ter revertido a transação. */ }
    throw erro
  }
}

function conflito(identidade) {
  throw erroPersistencia('CONFLITO_IDENTIDADE', `Conteúdo divergente para a identidade ${identidade}.`)
}

function gravarOrigem(db, identidade, origem) {
  const chave = [origem.fonte, origem.sha256, origem.posicao]
  const salvo = db.prepare('SELECT observacao_id FROM origens_observacao WHERE fonte=? AND sha256=? AND posicao=?').get(...chave)
  if (salvo) {
    if (salvo.observacao_id !== identidade) conflito(identidade)
  } else {
    db.prepare('INSERT INTO origens_observacao VALUES (?, ?, ?, ?)').run(...chave, identidade)
  }
}

function gravarObservacao(db, item) {
  const salvo = db.prepare('SELECT identidade, canal, registro FROM observacoes WHERE identidade=? OR attempt_id=?').all(item.identidade, item.attemptId)
  if (salvo.length) {
    if (salvo.length !== 1 || salvo[0].identidade !== item.identidade ||
      salvo[0].canal !== item.canal || salvo[0].registro !== item.registro) conflito(item.identidade)
  } else {
    db.prepare(`INSERT INTO observacoes(identidade, canal, servico_id, observado_ms, attempt_id,
      round_id, http_status, leitura_legada, resultado_jornada, registro) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(item.identidade, item.canal, item.servicoId, item.data, item.attemptId, item.roundId,
        item.http, item.legada, item.resultado, item.registro)
  }
  for (const origem of item.origens) gravarOrigem(db, item.identidade, origem)
  return salvo.length ? 'duplicado' : 'inserido'
}

function gravarTransicao(db, item) {
  const entidade = db.prepare('SELECT canal, servico_id FROM incidentes WHERE chave=?').get(item.chave)
  if (entidade) {
    if (entidade.canal !== item.canal || entidade.servico_id !== item.servicoId) conflito(item.chave)
  } else {
    db.prepare('INSERT INTO incidentes VALUES (?, ?, ?)').run(item.chave, item.canal, item.servicoId)
  }
  const salvo = db.prepare(`SELECT identidade, incidente_id, observacao_id, tipo, ocorrido_ms, registro
    FROM transicoes_incidente WHERE identidade=? OR (incidente_id=? AND observacao_id=? AND tipo=?)`)
    .all(item.identidade, item.chave, item.observacaoId, item.tipo)
  if (salvo.length) {
    const anterior = salvo[0]
    if (salvo.length !== 1 || anterior.identidade !== item.identidade || anterior.incidente_id !== item.chave ||
      anterior.observacao_id !== item.observacaoId || anterior.tipo !== item.tipo ||
      anterior.ocorrido_ms !== item.data || anterior.registro !== item.registro) conflito(item.identidade)
    return 'duplicado'
  }
  db.prepare(`INSERT INTO transicoes_incidente(identidade, incidente_id, observacao_id, canal,
    servico_id, tipo, ocorrido_ms, estado, registro) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(item.identidade, item.chave, item.observacaoId, item.canal, item.servicoId,
      item.tipo, item.data, item.estado, item.registro)
  return 'inserido'
}

const ordem = 'ORDER BY observado_ms DESC, sequencia DESC'
const registro = linha => linha ? JSON.parse(linha.registro) : null

export function criarRepositorio(db) {
  return {
    publicar(lote, conferirPrazo) {
      const { observacoes = [], transicoes = [] } = lote ?? {}
      if (!Array.isArray(observacoes) || !Array.isArray(transicoes) || observacoes.length + transicoes.length > 1000) {
        throw erroPersistencia('LOTE_INVALIDO', 'Forneça até 1.000 observações e transições por lote.')
      }
      const entradas = observacoes.map(normalizarObservacao)
      const eventos = transicoes.map(normalizarTransicao)
      conferirPrazo()
      return transacao(db, 'BEGIN IMMEDIATE', conferirPrazo, () => ({
        observacoes: entradas.map(item => ({ identidade: item.identidade, resultado: gravarObservacao(db, item) })),
        transicoes: eventos.map(item => ({ identidade: item.identidade, resultado: gravarTransicao(db, item) })),
      }))
    },
    consultarHttp(id, conferirPrazo) {
      texto(id, 'serviço')
      return transacao(db, 'BEGIN', conferirPrazo, () => {
        const buscar = condicao => registro(db.prepare(`SELECT registro FROM observacoes
          WHERE canal='pagina' AND servico_id=? ${condicao} ${ordem} LIMIT 1`).get(id))
        const ultimaTentativa = buscar('')
        const ultimaResposta = buscar('AND http_status IS NOT NULL')
        return { ultimaTentativa, ultimaResposta, leitura: ultimaResposta ?? buscar('AND leitura_legada=1') }
      })
    },
    listarObservacoes({ canal, servicoId, desde = null, limite = 1000 }) {
      if (!['pagina', 'jornada'].includes(canal) || !Number.isInteger(limite) || limite < 1 || limite > 10000 ||
        (desde !== null && !Number.isSafeInteger(desde))) throw erroPersistencia('CONSULTA_INVALIDA', 'Filtro inválido.')
      texto(servicoId, 'serviço')
      const condicao = desde === null ? '' : 'AND observado_ms >= ?'
      const parametros = desde === null ? [canal, servicoId, limite] : [canal, servicoId, desde, limite]
      return db.prepare(`SELECT identidade, registro FROM observacoes WHERE canal=? AND servico_id=?
        ${condicao} ${ordem} LIMIT ?`).all(...parametros)
        .map(linha => ({ identidade: linha.identidade, registro: registro(linha) }))
    },
    listarIncidentes({ canal, servicoId }) {
      if (!['pagina', 'jornada'].includes(canal)) throw erroPersistencia('CONSULTA_INVALIDA', 'Canal inválido.')
      texto(servicoId, 'serviço')
      return db.prepare(`SELECT t.registro FROM incidentes i JOIN transicoes_incidente t
        ON t.sequencia = (SELECT MAX(sequencia) FROM transicoes_incidente WHERE incidente_id=i.chave)
        WHERE i.canal=? AND i.servico_id=? ORDER BY t.sequencia DESC`).all(canal, servicoId).map(registro)
    },
    listarTransicoes({ chave, limite = 1000 }) {
      texto(chave, 'incidente')
      if (!Number.isInteger(limite) || limite < 1 || limite > 10000) throw erroPersistencia('CONSULTA_INVALIDA', 'Limite inválido.')
      return db.prepare(`SELECT identidade, observacao_id, tipo, ocorrido_ms, registro
        FROM transicoes_incidente WHERE incidente_id=? ORDER BY sequencia DESC LIMIT ?`).all(chave, limite)
        .map(linha => ({ identidade: linha.identidade, observacaoId: linha.observacao_id,
          tipo: linha.tipo, ocorridoMs: linha.ocorrido_ms, incidente: registro(linha) }))
    },
  }
}
