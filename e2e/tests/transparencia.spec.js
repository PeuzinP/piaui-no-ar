import { expect, test } from '@playwright/test'
import { api, portal, verificarDespesas } from '../jornadas-publicas/despesas.mjs'
import { salvarRelatorio } from '../jornadas-publicas/relatorios.mjs'

const consulta = `<title>Portal da Transparência</title><h1>Despesas</h1>
  <button id="select-execicio" data-filtro="exercicio">2026</button>
  <button id="select-referencia-de" data-filtro="referencia_de">Janeiro</button>
  <button id="select-referencia-ate" data-filtro="referencia_ate">Janeiro</button>
  <div><input id="select-orgao" role="combobox"><button data-filtro="orgao_id">Abrir</button></div>
  <div id="opcoes"></div><div id="resultados"></div>
  <script>
    const filtros = new URLSearchParams({exercicio:'2026',referencia_de:'1',referencia_ate:'1',page:'1'});
    const valores = {exercicio:['2024','2024'],referencia_de:['Dezembro','12'],
      referencia_ate:['Dezembro','12'],orgao_id:['SECRETARIA DA EDUCAÇÃO','14']};
    for (const controle of document.querySelectorAll('[data-filtro]')) {
      controle.onclick = () => {
        const opcoes = document.getElementById('opcoes');
        const filtro = controle.dataset.filtro;
        const [rotulo, valor] = valores[filtro];
        opcoes.innerHTML = '<button role="option">' + rotulo + '</button>';
        opcoes.firstElementChild.onclick = async () => {
          opcoes.replaceChildren();
          filtros.set(filtro, valor);
          history.replaceState(null, '', '/despesas?' + filtros);
          if (filtro !== 'orgao_id') { controle.textContent = rotulo; return; }
          document.getElementById('select-orgao').value = rotulo;
          const url = '${api}/api/v2/despesas/' + filtros.get('exercicio') + '/' +
            filtros.get('referencia_de') + '/' + filtros.get('referencia_ate') + '/?page=1&orgao_id=' + valor;
          const resposta = await fetch(url);
          if (resposta.ok) document.getElementById('resultados').innerHTML = await resposta.text();
        };
      };
    }
  </script>`
const tabela = `<table><thead><tr><th>Órgão</th><th>Data de Emissão</th><th>Empenhado</th></tr></thead>
  <tbody><tr><td>14 - SECRETARIA DA EDUCAÇÃO</td><td>12/12/2024</td><td>1,00</td></tr></tbody></table>`

async function simularPortal(context, status, resultado = tabela) {
  await context.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin === portal && url.pathname === '/') {
      return route.fulfill({
        status: status === 403 ? 403 : 200, contentType: 'text/html; charset=utf-8',
        body: status === 404 ? '<title>Página alterada</title>'
          : '<title>Portal da Transparência</title><a aria-label="Despesas: informações" href="/despesas">Despesas</a>',
      })
    }
    if (url.origin === portal && url.pathname === '/despesas') {
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: consulta })
    }
    if (url.origin === api) {
      expect(url.pathname).toBe('/api/v2/despesas/2024/12/12/')
      expect(url.searchParams.get('orgao_id')).toBe('14')
      expect(route.request().method()).toBe('GET')
      return route.fulfill({
        status, headers: { 'Access-Control-Allow-Origin': portal },
        contentType: 'text/html; charset=utf-8', body: status === 200 ? resultado : '',
      })
    }
    return route.abort()
  })
}

test('registra a consulta filtrada e exibe o resultado da API ao lado da página', async ({ browser, page, request }) => {
  const contexto = await browser.newContext()
  try {
    await simularPortal(contexto, 200)
    const relatorio = await verificarDespesas(await contexto.newPage())
    expect(relatorio).toMatchObject({
      concluida: true, resultado: 'sucesso', primeiraEtapaComFalha: null,
      ultimaEtapaBemSucedida: 'Verificar resultado da consulta filtrada',
    })
    expect(relatorio.etapas.at(-1)).toMatchObject({ http: 200 })
    process.env.PIAUI_DATA_DIR = process.env.PIAUI_E2E_DATA_DIR
    await salvarRelatorio({ ...relatorio, origem: 'teste-controlado' })

    const resposta = await request.get('/api/jornadas-publicas/transparencia')
    await expect(resposta).toBeOK()
    expect(await resposta.json()).toMatchObject(relatorio)
    await page.goto('/')
    const cartao = page.getByRole('article').filter({
      has: page.getByRole('heading', { name: 'Portal da Transparência', exact: true }),
    })
    await expect(cartao.getByText('Página: Ainda sem checagem')).toBeVisible()
    await expect(cartao.getByText('Jornada pública: Consulta filtrada verificada')).toBeVisible()
    await cartao.getByRole('button', { name: 'Jornada pública' }).click()
    const modal = page.getByRole('dialog', { name: 'Jornada pública Portal da Transparência' })
    await expect(modal.getByText(/Tabela de despesas com pelo menos uma linha/)).toBeVisible()
  } finally {
    await contexto.close()
  }
})

for (const [status, resultado, etapa] of [
  [503, 'falha_servico', 'Verificar resultado da consulta filtrada'],
  [403, 'bloqueio_monitor', 'Abrir o Portal da Transparência'],
  [404, 'mudanca_interface', 'Abrir o Portal da Transparência'],
]) {
  test(`classifica ${resultado} na primeira etapa que falha`, async ({ context, page }) => {
    await simularPortal(context, status)
    const relatorio = await verificarDespesas(page)
    expect(relatorio).toMatchObject({ concluida: false, resultado, primeiraEtapaComFalha: etapa })
    expect(relatorio.etapas.at(-1).http).toBe(status === 404 ? 200 : status)
  })
}

test('uma linha fora do período torna a consulta inconclusiva mesmo com HTTP 200', async ({ context, page }) => {
  await simularPortal(context, 200, tabela.replace('12/12/2024', '12/11/2024'))
  const relatorio = await verificarDespesas(page)
  expect(relatorio).toMatchObject({
    concluida: false, resultado: 'inconclusiva',
    primeiraEtapaComFalha: 'Verificar resultado da consulta filtrada',
    ultimaEtapaBemSucedida: 'Aplicar exercício, referências e órgão',
  })
})
