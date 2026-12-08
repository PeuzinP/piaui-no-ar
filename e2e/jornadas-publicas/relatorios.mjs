import { appendFile, mkdir, rename, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

export async function salvarRelatorio(relatorio) {
  const pasta = process.env.PIAUI_DATA_DIR
    ? pathToFileURL(resolve(process.env.PIAUI_DATA_DIR) + sep)
    : new URL('../../backend/data/', import.meta.url)
  const nome = `jornada-publica-${relatorio.id}`
  const temporario = new URL(`${nome}-${randomUUID()}.tmp`, pasta)
  await mkdir(pasta, { recursive: true })
  await appendFile(new URL(`${nome}.ndjson`, pasta), JSON.stringify(relatorio) + '\n', 'utf8')
  await writeFile(temporario, JSON.stringify(relatorio, null, 2), 'utf8')
  await rename(temporario, new URL(`${nome}.json`, pasta))
}
