import { isAbsolute } from 'node:path'
import { Worker } from 'node:worker_threads'
import { erroPersistencia } from './contratos.mjs'

function inteiro(valor, nome, minimo, maximo) {
  if (!Number.isInteger(valor) || valor < minimo || valor > maximo) {
    throw new RangeError(`${nome} deve estar entre ${minimo} e ${maximo}.`)
  }
  return valor
}

function desserializarErro(info) {
  return Object.assign(new Error(info.message), { code: info.code, errcode: info.errcode })
}

// Uma única solicitação em trânsito. Os prazos incluem espera na fila e retries.
export async function abrirPersistencia({
  arquivo, timeoutMs = 1000, timeoutInicialMs = 5000, maxPendentes = 32,
  busyTimeoutMs = 30, maxRetries = 20,
} = {}) {
  if (typeof arquivo !== 'string' || !isAbsolute(arquivo)) {
    throw new TypeError('Informe o caminho absoluto do banco SQLite.')
  }
  inteiro(timeoutMs, 'timeoutMs', 1, 60000)
  inteiro(timeoutInicialMs, 'timeoutInicialMs', 1, 60000)
  inteiro(maxPendentes, 'maxPendentes', 1, 1000)
  inteiro(busyTimeoutMs, 'busyTimeoutMs', 1, 1000)
  inteiro(maxRetries, 'maxRetries', 0, 100)
  const prazoInicial = Date.now() + timeoutInicialMs
  const worker = new Worker(new URL('./worker.mjs', import.meta.url), {
    workerData: { arquivo, prazoInicial, busyTimeoutMs, maxRetries },
  })
  let estado = 'abrindo'
  let ativo
  let sequencia = 0
  let fechamento
  const fila = []
  const saida = new Promise(resolve => worker.once('exit', resolve))
  let resolverInicial
  let rejeitarInicial
  const inicial = new Promise((resolve, reject) => {
    resolverInicial = resolve
    rejeitarInicial = reject
  })
  const timerInicial = setTimeout(() => falhar(erroPersistencia('PRAZO_INICIAL', 'Prazo de abertura excedido.')), timeoutInicialMs)

  function resolver(item, erro, resultado) {
    clearTimeout(item.timer)
    if (erro) item.reject(erro)
    else item.resolve(resultado)
  }

  function falhar(erro) {
    if (estado === 'falhou' || estado === 'fechado') return
    const abrindo = estado === 'abrindo'
    estado = 'falhou'
    clearTimeout(timerInicial)
    if (abrindo) rejeitarInicial(erro)
    if (ativo) {
      resolver(ativo, erro)
      ativo = undefined
    }
    for (const item of fila.splice(0)) resolver(item, erroPersistencia('WORKER_INDISPONIVEL', 'Worker SQLite indisponível.'))
    // O término pode aguardar uma chamada nativa em progresso.
    worker.terminate().catch(() => {})
  }

  function despachar() {
    if (ativo || !fila.length || !['aberto', 'encerrando'].includes(estado)) return
    const item = fila.shift()
    if (Date.now() >= item.prazo) {
      resolver(item, erroPersistencia('PRAZO_FILA', 'Prazo excedido antes do envio ao worker.'))
      despachar()
      return
    }
    ativo = item
    try {
      worker.postMessage({ id: item.id, metodo: item.metodo, argumento: item.argumento, prazo: item.prazo })
    } catch (erro) {
      ativo = undefined
      resolver(item, erro)
      despachar()
    }
  }

  async function solicitar(metodo, argumento, opcoes = {}, interno = false) {
    if (!interno && estado !== 'aberto') return Promise.reject(erroPersistencia('WORKER_INDISPONIVEL', 'Persistência indisponível.'))
    if (!interno && fila.length + Number(Boolean(ativo)) >= maxPendentes) {
      return Promise.reject(erroPersistencia('FILA_CHEIA', 'Limite de operações pendentes atingido.'))
    }
    const timeout = inteiro(opcoes.timeoutMs ?? timeoutMs, 'timeoutMs', 1, 60000)
    const prazo = Date.now() + timeout
    if (metodo === 'publicar' && (!argumento || typeof argumento !== 'object' || Array.isArray(argumento) ||
      !Array.isArray(argumento.observacoes ?? []) || !Array.isArray(argumento.transicoes ?? []) ||
      (argumento.observacoes?.length ?? 0) + (argumento.transicoes?.length ?? 0) > 1000)) {
      return Promise.reject(erroPersistencia('LOTE_INVALIDO', 'Forneça até 1.000 observações e transições por lote.'))
    }
    // Copia na admissão: o chamador pode modificar seu objeto enquanto aguarda a fila.
    let copia
    try { copia = structuredClone(argumento) } catch (erro) {
      return Promise.reject(metodo === 'publicar'
        ? erroPersistencia('REGISTRO_INVALIDO', 'Lote incompatível com serialização de registros.') : erro)
    }
    if (Date.now() >= prazo) return Promise.reject(erroPersistencia('PRAZO_FILA', 'Prazo excedido antes do envio ao worker.'))
    return new Promise((resolve, reject) => {
      const item = { id: ++sequencia, metodo, argumento: copia, prazo, resolve, reject }
      item.timer = setTimeout(() => {
        if (ativo === item) {
          // Commit pode ter ocorrido antes de perder a resposta. Reabrir e repetir por identidade.
          falhar(erroPersistencia('PRAZO_INDETERMINADO', 'Prazo excedido após envio; resultado não confirmado.'))
        } else {
          const indice = fila.indexOf(item)
          if (indice >= 0) fila.splice(indice, 1)
          resolver(item, erroPersistencia('PRAZO_FILA', 'Prazo excedido antes do envio ao worker.'))
        }
      }, Math.max(1, prazo - Date.now()))
      fila.push(item)
      despachar()
    })
  }

  worker.on('message', mensagem => {
    if (estado === 'abrindo') {
      if (mensagem.tipo === 'falhaInicial') falhar(desserializarErro(mensagem.erro))
      else if (mensagem.tipo === 'pronto') {
        if (Date.now() >= prazoInicial) {
          falhar(erroPersistencia('PRAZO_INICIAL', 'Prazo de abertura excedido.'))
          return
        }
        clearTimeout(timerInicial)
        estado = 'aberto'
        resolverInicial(mensagem.configuracao)
      }
      return
    }
    if (!ativo || mensagem.id !== ativo.id) return
    const item = ativo
    if (Date.now() >= item.prazo) {
      falhar(erroPersistencia('PRAZO_INDETERMINADO', 'Prazo excedido após envio; resultado não confirmado.'))
      return
    }
    ativo = undefined
    if (item.metodo === 'encerrar' && !mensagem.erro) estado = 'fechado'
    resolver(item, mensagem.erro && desserializarErro(mensagem.erro), mensagem.resultado)
    despachar()
  })
  worker.on('error', erro => falhar(erroPersistencia('WORKER_FALHOU', `Worker SQLite falhou: ${erro.message}`)))
  worker.on('exit', codigo => {
    if (estado !== 'fechado') falhar(erroPersistencia('WORKER_ENCERROU', `Worker SQLite encerrou (código ${codigo}); resultado não confirmado.`))
  })

  const configuracao = await inicial.catch(async erro => {
    if (erro.code !== 'PRAZO_INICIAL') await saida
    throw erro
  })

  function encerrar() {
    if (fechamento) return fechamento
    if (estado !== 'aberto') return saida.then(() => {})
    estado = 'encerrando'
    fechamento = solicitar('encerrar', null, { timeoutMs: timeoutInicialMs }, true)
      .then(() => saida.then(() => {}))
      .catch(erro => { falhar(erro); throw erro })
    return fechamento
  }

  async function abortar() {
    falhar(erroPersistencia('WORKER_ABORTADO', 'Worker abortado; resultado em trânsito não confirmado.'))
    await saida
  }

  return {
    configuracao: Object.freeze(configuracao),
    publicar: (lote, opcoes) => solicitar('publicar', lote, opcoes),
    consultarHttp: (id, opcoes) => solicitar('consultarHttp', id, opcoes),
    listarObservacoes: (filtro, opcoes) => solicitar('listarObservacoes', filtro, opcoes),
    listarIncidentes: (filtro, opcoes) => solicitar('listarIncidentes', filtro, opcoes),
    listarTransicoes: (filtro, opcoes) => solicitar('listarTransicoes', filtro, opcoes),
    encerrar, abortar,
  }
}
