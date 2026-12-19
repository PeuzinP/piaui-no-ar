// Worker fixture: instrumenta apenas o COMMIT da publicação, depois da inicialização real.
import { DatabaseSync } from 'node:sqlite'
import { parentPort, workerData } from 'node:worker_threads'

let publicar = false
parentPort.on('message', ({ metodo }) => { publicar = metodo === 'publicar' })
const exec = DatabaseSync.prototype.exec
function interromper() {
  parentPort.postMessage({ tipo: 'barreira', fase: workerData.fase })
  // Não retornar à implementação se a thread não for terminada de imediato.
  Atomics.wait(new Int32Array(workerData.sinal), 0, 0, 10000)
  process.exit(91)
}
DatabaseSync.prototype.exec = function (sql) {
  if (publicar && sql === 'COMMIT' && workerData.fase === 'antes-commit') interromper()
  const resultado = exec.call(this, sql)
  if (publicar && sql === 'COMMIT' && workerData.fase === 'depois-commit') interromper()
  return resultado
}

await import('../worker.mjs')
