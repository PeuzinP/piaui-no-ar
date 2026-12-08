import { expect, test } from '@playwright/test'
import { novasJornadas } from '../jornadas-publicas/novas-jornadas.mjs'
import { verificarEntrada } from '../jornadas-publicas/verificar-entrada.mjs'
import { salvarRelatorio } from '../jornadas-publicas/relatorios.mjs'

const detran = 'https://portal.pi.gov.br/detran'
const listaDetran = `${detran}/servicos-de-veiculo/`
const emissao = `${detran}/emissao-de-licenciamento/`
const getran = 'https://www.pi.getran.com.br/site/apps/veiculo/filtroplacarenavam-consultaveiculo.jsp'
const consultaIpva = 'https://webas.sefaz.pi.gov.br/dar-ipva/'
const empresas = 'https://www.piauidigital.pi.gov.br'
const govpi = 'https://pidigital.pi.gov.br'
const categoria = '/app/catalog/list/transporte-e-veiculos'
const ficha = '/app/catalog/transporte-e-veiculos/consultar-meus-veiculos'
const perfil = `${govpi}/app/app-perfil-servidor`
const login = 'https://login.pi.gov.br/auth/realms/pi/protocol/openid-connect/auth'
const fala = 'https://falabr.cgu.gov.br'
const informa = 'https://informabr.cgu.gov.br'
const saude = 'https://app.piauisaudedigital.com.br'
const orgaos = 'https://api-laibr.cgu.gov.br/publico/busca/pedidos/orgaos'
const formulario = `<form><label>Placa <input></label><label>RENAVAM <input></label><button>Consultar</button></form>`

const cenarios = {
  'detran-veiculos': {
    [listaDetran]: `<h1>Serviços de Veículo</h1><a href="${emissao}">↗ Emissão de Licenciamento</a>`,
    [emissao]: `<h1>Emissão de Licenciamento</h1><iframe title="Consulta de licenciamento" src="${getran}"></iframe>`,
    [getran]: formulario,
  },
  'sefaz-ipva': {
    [`${empresas}/portal/servico/sefaz-ipva`]: `<h1>SEFAZ – IPVA</h1>
      <form method="post" action="${consultaIpva}"><button>Pagamento Consulta de IPVA</button></form>`,
    [consultaIpva]: `<h2>Consultar IPVA</h2>${formulario}`,
  },
  govpi: {
    [`${govpi}/app/catalog`]: `<a href="${categoria}">Serviços de transporte e veículos do Detran</a>`,
    [`${govpi}${categoria}`]: `<h1>Transporte e Veículos</h1><div id="resultado"></div><script>
      const opcoes = {method:'POST', headers:{'content-type':'application/json'}};
      fetch('/v1/search',{...opcoes,body:JSON.stringify({groups:['CATALOG'], category:'transporte-e-veiculos', from:1})}).catch(()=>{});
      fetch('/v1/search',{...opcoes,body:JSON.stringify({groups:['CATALOG'], category:'transporte-e-veiculos', from:0})})
        .then(async r => {if(r.ok) document.getElementById('resultado').innerHTML = await r.text();});
      </script>`,
    [`${govpi}/v1/search`]: `<h5 onclick="location.href='${ficha}'">Consultar meus veículos</h5>`,
    [`${govpi}${ficha}`]: `<p>Consultar Meus Veículos</p>
      <button aria-label="Acessar serviço digital: Consultar Meus Veículos">Acessar Serviço Digital</button>`,
  },
  'govpi-empresas': {
    [`${empresas}/`]: `<h2>Serviços integrados</h2><article><h3>Abertura de Empresa</h3>
      <a href="/portal/servico/abertura-de-empresa">Acessar o Serviço</a></article>`,
    [`${empresas}/portal/servico/abertura-de-empresa`]: `<h1>Abertura de Empresa</h1>
      <button>Abertura de Matriz</button><button>Abertura de Startup</button>`,
  },
  'piaui-saude-digital': {
    [`${saude}/`]: `<script>history.replaceState(null, '', '/auth/login')</script>
      <button>Sign in with Gov.br</button><button>SIGN IN PIAUÍ SAÚDE DIGITAL</button>`,
  },
  'portal-servidor': {
    'https://www.pi.gov.br/': `<a href="${perfil}#state=exemplo&code=descartar">Contracheque Online</a>`,
    [perfil]: `<script>location.replace('${login}?state=descartar')</script>`,
    [login]: '<label for="cpf">CPF</label><input id="cpf"><label for="senha">Senha</label><input id="senha" type="password">',
  },
  'fala-br': {
    [`${fala}/v2/`]: '<a href="/web/manifestacao/selecionarsubtipoformulario?tipo=8">Pedido de Acesso à Informação</a>',
    [`${fala}/web/manifestacao/selecionarsubtipoformulario`]:
      '<script>location.replace("/web/cidadao/novo-informa-br")</script>',
    [`${fala}/web/cidadao/novo-informa-br`]: `<p>Acesso à informação agora é no Informa.BR!</p>
      <button onclick="location.href='${informa}/'">Acessar o Informa.BR</button>`,
    [`${informa}/`]: '<a href="/busca">Busca LAI: consulte pedidos já respondidos</a>',
    [`${informa}/busca`]: `<h2>Busca LAI</h2><input type="search"><button>Buscar</button>
      <script>fetch('${orgaos}').catch(()=>{});</script>`,
    [orgaos]: { json: [{ nome: 'Órgão de teste' }], headers: { 'Access-Control-Allow-Origin': informa } },
  },
}

async function rodar(context, page, id, substituicoes = {}) {
  const paginas = { ...cenarios[id], ...substituicoes }
  const requisicoes = []
  await context.route('**/*', async route => {
    const requisicao = route.request()
    const alvo = new URL(requisicao.url())
    const url = alvo.origin + alvo.pathname
    const mock = paginas[url]
    requisicoes.push({ url, metodo: requisicao.method(), corpo: requisicao.postData() })
    if (!mock || mock === 'connectionrefused') return route.abort(mock || 'failed')
    if (typeof mock === 'string') {
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html>' + mock })
    }
    return route.fulfill(mock)
  })
  const relatorio = await verificarEntrada(page, novasJornadas.find(item => item.id === id))
  return { relatorio, requisicoes }
}

for (const { id } of novasJornadas) {
  test(`${id} confirma os controles públicos e publica o relatório pela API`, async ({ context, page, request }) => {
    const { relatorio, requisicoes } = await rodar(context, page, id)
    expect(relatorio.resultado, JSON.stringify(relatorio.etapas)).toBe('sucesso')
    expect(relatorio.ultimaEtapaBemSucedida).toBe(relatorio.etapas.at(-1).nome)
    expect(relatorio.primeiraEtapaComFalha).toBeNull()
    expect(relatorio.duracaoMs).toBeGreaterThan(0)
    expect(Number.isNaN(Date.parse(relatorio.executadoEm))).toBe(false)
    const envios = requisicoes.filter(item => item.metodo === 'POST')
    if (id === 'govpi') {
      expect(envios).toHaveLength(1)
      expect(envios[0].url).toBe(`${govpi}/v1/search`)
      expect(JSON.parse(envios[0].corpo)).toEqual({ groups: ['CATALOG'], category: 'transporte-e-veiculos', from: 0 })
    } else {
      expect(envios).toHaveLength(0)
    }
    if (id === 'detran-veiculos') expect(relatorio.etapas.at(-1).detalhe).toContain('no iframe')
    if (id === 'portal-servidor') {
      expect(relatorio.etapas.at(-1).url).toBe(perfil)
      expect(relatorio.etapas.at(-1).urlDestino).toBe(login)
      expect(JSON.stringify(relatorio)).not.toContain('descartar')
    }

    process.env.PIAUI_DATA_DIR = process.env.PIAUI_E2E_DATA_DIR
    await salvarRelatorio({ ...relatorio, origem: 'teste-controlado' })
    const resposta = await request.get(`/api/jornadas-publicas/${id}`)
    await expect(resposta).toBeOK()
    expect(await resposta.json()).toMatchObject(relatorio)
  })
}

test('Licenciamento verifica os controles na página quando o link é direto', async ({ context, page }) => {
  const { relatorio } = await rodar(context, page, 'detran-veiculos', {
    [listaDetran]: `<h1>Serviços de Veículo</h1><a href="${getran}">Emissão de Licenciamento</a>`,
  })
  expect(relatorio.resultado).toBe('sucesso')
  expect(relatorio.etapas.at(-1).detalhe).toContain('na página principal')
})

for (const [resposta, resultado, codigo] of [
  [{ status: 503 }, 'falha_servico', undefined],
  ['connectionrefused', 'inconclusiva', 'ERR_CONNECTION_REFUSED'],
  ['<h1>Tela genérica</h1>', 'mudanca_interface', undefined],
]) {
  test(`Licenciamento registra ${resultado} no formulário incorporado`, async ({ context, page }) => {
    const { relatorio } = await rodar(context, page, 'detran-veiculos', { [getran]: resposta })
    expect(relatorio).toMatchObject({
      resultado, ultimaEtapaBemSucedida: 'Localizar Emissão de Licenciamento',
      primeiraEtapaComFalha: 'Verificar o formulário de licenciamento',
    })
    if (codigo) expect(relatorio.etapas.at(-1).codigoErro).toBe(codigo)
  })
}

test('Busca LAI registra bloqueio da API de órgãos após renderizar a tela pública', async ({ context, page }) => {
  const { relatorio } = await rodar(context, page, 'fala-br', {
    [orgaos]: { status: 403, headers: { 'Access-Control-Allow-Origin': informa } },
  })
  expect(relatorio).toMatchObject({
    resultado: 'bloqueio_monitor',
    ultimaEtapaBemSucedida: 'Abrir a tela pública Busca LAI',
    primeiraEtapaComFalha: 'Verificar a resposta do filtro público de órgãos',
  })
  expect(relatorio.etapas.at(-1)).toMatchObject({ http: 403, urlEvidencia: orgaos })
})

test('painel apresenta as dez coberturas e o acesso à informação pelo Informa.BR', async ({ browser, page, request }) => {
  const contexto = await browser.newContext()
  try {
    const { relatorio } = await rodar(contexto, await contexto.newPage(), 'fala-br')
    expect(relatorio.resultado).toBe('sucesso')
    process.env.PIAUI_DATA_DIR = process.env.PIAUI_E2E_DATA_DIR
    await salvarRelatorio({ ...relatorio, origem: 'teste-controlado' })
  } finally {
    await contexto.close()
  }

  const resposta = await request.get('/api/services')
  const servicos = await resposta.json()
  expect(servicos.filter(item => item.jornadaPublica)).toHaveLength(10)
  expect(servicos.find(item => item.id === 'portal-servidor').url).toBe(perfil)
  await page.goto('/')
  const cartao = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Acesso à informação', exact: true }) })
  await expect(cartao.getByText('Jornada pública: Busca pública de acesso à informação verificada')).toBeVisible()
  await cartao.getByRole('button', { name: 'Jornada pública' }).click()
  const modal = page.getByRole('dialog', { name: 'Jornada pública Acesso à informação' })
  await expect(modal.getByText('Abrir a tela pública Busca LAI', { exact: true })).toBeVisible()
  const filtro = modal.getByRole('listitem').filter({ hasText: 'Verificar a resposta do filtro público de órgãos' })
  await filtro.getByText('Ver evidências', { exact: true }).click()
  await expect(filtro.getByText(orgaos, { exact: true })).toBeVisible()
})
