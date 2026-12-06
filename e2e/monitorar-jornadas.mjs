import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { setTimeout as esperar } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const playwright = require.resolve('@playwright/test/cli')
const pasta = fileURLToPath(new URL('./', import.meta.url))
const intervaloMs = 30 * 60_000

function executarRodada() {
  return new Promise((resolve, reject) => {
    const processo = spawn(process.execPath, [
      playwright,
      'test',
      'detran-cnh.spec.mjs',
      'diario-oficial.spec.mjs',
      '--config=playwright.jornada-publica.config.js',
      '--max-failures=0',
      '--global-timeout=120000',
      '--reporter=line',
    ], {
      cwd: pasta,
      stdio: 'inherit',
    })

    processo.once('error', reject)
    processo.once('close', codigo => resolve(codigo))
  })
}

console.log('Monitor de jornadas públicas iniciado. Intervalo: 30 minutos.')

while (true) {
  const inicio = Date.now()
  console.log(`\n[${new Date(inicio).toISOString()}] Iniciando rodada pública.`)

  try {
    const codigo = await executarRodada()
    console.log(codigo === 0
      ? 'Rodada concluída sem falhas.'
      : `Rodada com falha ou erro de execução (código ${codigo}). Confira os relatórios.`)
  } catch (erro) {
    console.error('Não foi possível iniciar a rodada:', erro.message)
  }

  // Mantém a cadência entre inícios, sem sobrepor rodadas.
  await esperar(Math.max(1000, intervaloMs - (Date.now() - inicio)))
}