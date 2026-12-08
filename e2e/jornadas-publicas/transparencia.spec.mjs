import { expect, test } from '@playwright/test'
import { verificarDespesas } from './despesas.mjs'
import { salvarRelatorio } from './relatorios.mjs'

test('consulta despesas públicas do Piauí com filtros históricos', async ({ page }) => {
  test.setTimeout(65_000)
  const relatorio = { ...await verificarDespesas(page), origem: 'portal-publico-oficial' }
  await salvarRelatorio(relatorio)
  const falha = relatorio.etapas.find(etapa => !etapa.passou)
  expect(relatorio.resultado, falha ? JSON.stringify(falha) : undefined).toBe('sucesso')
})
