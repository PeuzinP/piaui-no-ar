import { expect, test } from '@playwright/test'
import { unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

test('gera um único rascunho após repetição da falha de CNH', async ({ request }) => {
  const arquivo = join(process.env.PIAUI_E2E_DATA_DIR, 'jornada-publica-detran-cnh.ndjson')
  const executadoEm = new Date(Date.now() - 60_000).toISOString()
  const leitura = { id: 'detran-cnh', origem: 'teste-controlado', executadoEm, concluida: false, etapas: [
    { nome: 'Abrir catálogo', passou: true, http: 200 },
    { nome: 'Abrir renovação', passou: false, codigoErro: 'ERR_CERT_DATE_INVALID' },
  ] }
  const ler = async () => {
    const resposta = await request.get('/api/incidentes/abertos')
    await expect(resposta).toBeOK()
    return (await resposta.json()).incidentes
  }
  try {
    await writeFile(arquivo, [leitura, leitura].map(item => JSON.stringify(item)).join('\n') + '\n')
    expect((await ler()).find(item => item.id === 'detran-cnh')).toBeUndefined()
    const repeticao = { ...leitura, executadoEm: new Date().toISOString() }
    await writeFile(arquivo, [leitura, repeticao, repeticao].map(item => JSON.stringify(item)).join('\n') + '\n')
    const [incidente] = await ler()
    expect(incidente).toMatchObject({ id: 'detran-cnh', confirmadoEm: repeticao.executadoEm,
      falhasConsecutivas: 2, ouvidoria: { estado: 'rascunho_disponivel' } })
    expect((await ler()).filter(item => item.id === 'detran-cnh')).toHaveLength(1)
    expect((await ler())[0].ouvidoria.id).toBe(incidente.chave)
  } finally {
    await unlink(arquivo)
  }
})

for (const [nome, viewport, isMobile] of [
  ['desktop', { width: 1440, height: 900 }, false],
  ['celular', { width: 390, height: 844 }, true],
]) {
  test.describe(nome, () => {
    test.use({ viewport, isMobile, hasTouch: isMobile })

    test('abre os detalhes por teclado e expõe o rascunho simulado', async ({ page, context }) => {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      await page.goto('/?demo=ouvidoria')
      await expect(page.getByRole('heading', { name: 'O que precisa de atenção agora?' })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Ver detalhes de Renovação de CNH' })).toBeVisible()
      await page.keyboard.press('Tab')
      await expect(page.getByRole('link', { name: 'Pular para os incidentes' })).toBeFocused()
      await page.keyboard.press('Enter')
      const botao = page.getByRole('button', { name: 'Ver detalhes de Renovação de CNH' })
      await page.keyboard.press('Tab')
      await expect(botao).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.getByText('Simulação local', { exact: true })).toBeVisible()
      const regiao = page.getByRole('region', { name: 'Demonstração de ouvidoria' })
      expect(await regiao.getByRole('heading', { level: 3 }).allTextContents()).toEqual([
        'O que funcionou', 'Onde falhou', 'Quando aconteceu', 'Ouvidoria',
      ])
      const texto = page.getByRole('textbox', { name: 'Texto para e-mail ou Fala.BR' })
      await expect(texto).toHaveValue(/SIMULAÇÃO LOCAL[\s\S]+ERR_CERT_DATE_INVALID/)
      await page.getByRole('button', { name: 'Copiar rascunho' }).click()
      await expect(page.getByText('Texto copiado.')).toBeVisible()
      const copiado = await page.evaluate(() => navigator.clipboard.readText())
      expect(copiado.replaceAll('\r\n', '\n')).toBe(await texto.inputValue())
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width)
      const navega = page.getByRole('navigation', { name: 'Navegação do painel' })
      const navBox = await navega.boundingBox()
      const heroBox = await page.getByRole('heading', { level: 1 }).boundingBox()
      if (isMobile) expect(navBox.y + navBox.height).toBeLessThan(heroBox.y)
      else expect(navBox.x + navBox.width).toBeLessThan(heroBox.x)

      const contraste = await page.getByText('Simulação local', { exact: true }).evaluate(badge => {
        function luminancia(cor) {
          const [r, g, b] = cor.match(/\d+/g).map(valor => Number(valor) / 255).map(canal =>
            canal <= 0.04045 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4)
          return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        const texto = luminancia(getComputedStyle(badge).color)
        const fundo = luminancia(getComputedStyle(badge.closest('.incident-card')).backgroundColor)
        return (Math.max(texto, fundo) + 0.05) / (Math.min(texto, fundo) + 0.05)
      })
      expect(contraste).toBeGreaterThanOrEqual(4.5)
    })
  })
}
