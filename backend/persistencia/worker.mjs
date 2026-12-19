import { DatabaseSync } from 'node:sqlite'
import { parentPort, workerData } from 'node:worker_threads'
import { setTimeout as esperar } from 'node:timers/promises'
import { erroPersistencia } from './contratos.mjs'
import { criarRepositorio } from './repositorio.mjs'
import { migrarSchema } from './schema.mjs'

const { arquivo, prazoInicial, busyTimeoutMs, maxRetries } = workerData
let db

function conferirPrazo(prazo) {
  if (Date.now() >= prazo) throw erroPersistencia('PRAZO_EXCEDIDO', 'Prazo da operação SQLite excedido.')
}

function ajustarBusyTimeout(conexao, prazo) {
  conferirPrazo(prazo)
  conexao.exec(`PRAGMA busy_timeout = ${Math.max(1, Math.min(busyTimeoutMs, prazo - Date.now()))}`)
}

async function comRetries(prazo, executar) {
  for (let tentativa = 0; ; tentativa++) {
    conferirPrazo(prazo)
    try {
      return executar()
    } catch (erro) {
      if (!Number.isInteger(erro.errcode) || (erro.errcode & 255) !== 5 || tentativa >= maxRetries) throw erro
      conferirPrazo(prazo)
      const atraso = Math.min(50, 5 * (tentativa + 1)) + Math.floor(Math.random() * 10)
      await esperar(Math.min(atraso, Math.max(1, prazo - Date.now())))
    }
  }
}

function abrir() {
  const conexao = new DatabaseSync(arquivo)
  try {
    ajustarBusyTimeout(conexao, prazoInicial)
    conexao.exec('PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL')
    migrarSchema(conexao, () => conferirPrazo(prazoInicial))
    ajustarBusyTimeout(conexao, prazoInicial)
    if (conexao.prepare('PRAGMA journal_mode=WAL').get().journal_mode !== 'wal' ||
      conexao.prepare('PRAGMA synchronous').get().synchronous !== 2 ||
      conexao.prepare('PRAGMA foreign_keys').get().foreign_keys !== 1) {
      throw erroPersistencia('CONFIGURACAO_SQLITE', 'Não foi possível configurar as PRAGMAs obrigatórias.')
    }
    conferirPrazo(prazoInicial)
    return conexao
  } catch (erro) {
    conexao.close()
    throw erro
  }
}

function serializarErro(erro) {
  return { message: erro.message, code: erro.code, errcode: erro.errcode }
}

try {
  db = await comRetries(prazoInicial, abrir)
  db.exec(`PRAGMA busy_timeout = ${busyTimeoutMs}`)
  const repositorio = criarRepositorio(db)
  parentPort.postMessage({ tipo: 'pronto', configuracao: {
    schemaVersion: db.prepare('PRAGMA user_version').get().user_version,
    journalMode: db.prepare('PRAGMA journal_mode').get().journal_mode,
    synchronous: db.prepare('PRAGMA synchronous').get().synchronous,
    foreignKeys: db.prepare('PRAGMA foreign_keys').get().foreign_keys === 1,
    busyTimeoutMs, node: process.version, sqlite: process.versions.sqlite,
  } })

  parentPort.on('message', async ({ id, metodo, argumento, prazo }) => {
    try {
      if (metodo === 'encerrar') {
        conferirPrazo(prazo)
        db.close()
        parentPort.postMessage({ id, resultado: null })
        parentPort.close()
        return
      }
      if (!Object.hasOwn(repositorio, metodo)) throw erroPersistencia('OPERACAO_INVALIDA', 'Operação desconhecida.')
      const resultado = await comRetries(prazo, () => {
        ajustarBusyTimeout(db, prazo)
        return repositorio[metodo](argumento, () => conferirPrazo(prazo))
      })
      parentPort.postMessage({ id, resultado })
    } catch (erro) {
      parentPort.postMessage({ id, erro: serializarErro(erro) })
    }
  })
} catch (erro) {
  db?.close()
  parentPort.postMessage({ tipo: 'falhaInicial', erro: serializarErro(erro) })
  parentPort.close()
}
