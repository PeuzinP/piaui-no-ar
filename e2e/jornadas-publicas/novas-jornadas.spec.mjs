import { expect, test } from '@playwright/test'
import { novasJornadas } from './novas-jornadas.mjs'
import { salvarRelatorio } from './relatorios.mjs'
import { verificarEntrada } from './verificar-entrada.mjs'

for (const jornada of novasJornadas) {
  test(jornada.id, async ({ page }) => {
    test.setTimeout(60_000)
    const relatorio = { ...await verificarEntrada(page, jornada), origem: 'portal-publico-oficial' }
    await salvarRelatorio(relatorio)
    const falha = relatorio.etapas.find(etapa => !etapa.passou)
    expect(relatorio.resultado, falha ? JSON.stringify(falha) : undefined).toBe('sucesso')
  })
}
