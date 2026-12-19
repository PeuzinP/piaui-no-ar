import { erroPersistencia, normalizarObservacao } from './contratos.mjs'

// A V2.1 seleciona a primeira ocorrência de attemptId após sua validação mínima,
// antes de ordenar pelo horário. Uma rejeição mais estrita não promove outra cópia.
function tentativaV21(entrada) {
  const item = entrada?.registro
  if (entrada?.canal !== 'pagina' || typeof item?.id !== 'string' || !item.id.trim() ||
    (item.checkedAt != null && typeof item.checkedAt !== 'string') ||
    (item.httpStatus != null && !Number.isInteger(item.httpStatus))) return null
  return typeof item.attemptId === 'string' && item.attemptId ? item.attemptId : null
}

function somarOrigens(destino, origens) {
  const existentes = new Set(destino.map(origem => JSON.stringify(origem)))
  for (const origem of origens) {
    const chave = JSON.stringify(origem)
    if (!existentes.has(chave)) {
      destino.push(origem)
      existentes.add(chave)
    }
  }
}

// Preparação pura de registros já decodificados. Não lê arquivos nem escreve no banco.
// A posição abaixo serve apenas para reconciliar o diagnóstico com a entrada.
export function classificarParaImportacao(entradas) {
  if (!Array.isArray(entradas)) throw erroPersistencia('LOTE_INVALIDO', 'Lista de registros esperada.')
  const primeirasTentativas = new Map()
  const candidatas = new Map()
  const ocorrencias = []
  for (const [indice, entrada] of entradas.entries()) {
    const attemptId = tentativaV21(entrada)
    const primeira = attemptId === null ? undefined : primeirasTentativas.get(attemptId)
    let item
    try {
      item = normalizarObservacao(entrada)
    } catch (erro) {
      if (erro.code !== 'REGISTRO_INVALIDO') throw erro
      if (attemptId !== null && primeira === undefined) primeirasTentativas.set(attemptId, { indice, invalida: true })
      ocorrencias.push({ indice, estado: 'invalido', codigo: erro.code, motivo: erro.message })
      continue
    }
    if (attemptId !== null && primeira === undefined) primeirasTentativas.set(attemptId, { indice, invalida: false })
    if (primeira?.invalida) {
      ocorrencias.push({ indice, identidade: item.identidade, estado: 'conflito', codigo: 'CONFLITO_IDENTIDADE',
        motivo: 'A primeira ocorrência histórica de attemptId é incompatível.', primeira: primeira.indice })
      continue
    }
    const anterior = candidatas.get(item.identidade)
    if (!anterior) {
      const observacao = { identidade: item.identidade, canal: item.canal, registro: JSON.parse(item.registro),
        origens: [...item.origens] }
      const ocorrencia = { indice, identidade: item.identidade, estado: 'aceito' }
      candidatas.set(item.identidade, { observacao, registro: item.registro, ocorrencia, ambigua: false })
      ocorrencias.push(ocorrencia)
    } else if (anterior.registro === item.registro) {
      somarOrigens(anterior.observacao.origens, item.origens)
      ocorrencias.push({ indice, identidade: item.identidade, estado: 'duplicado', primeira: anterior.ocorrencia.indice })
    } else {
      // A regra de primeira ocorrência vale para HTTP com attemptId. Para jornadas,
      // dois conteúdos distintos com a mesma chave natural exigem reconciliação.
      if (item.canal === 'jornada') {
        anterior.ambigua = true
        anterior.ocorrencia.estado = 'conflito'
        anterior.ocorrencia.codigo = 'CONFLITO_IDENTIDADE'
        anterior.ocorrencia.motivo = 'Chave da jornada com conteúdos divergentes.'
      }
      ocorrencias.push({ indice, identidade: item.identidade, estado: 'conflito', codigo: 'CONFLITO_IDENTIDADE',
        motivo: 'Conteúdo divergente para a mesma identidade.', primeira: anterior.ocorrencia.indice })
    }
  }
  return {
    observacoes: [...candidatas.values()].filter(item => !item.ambigua).map(item => item.observacao),
    ocorrencias,
  }
}
