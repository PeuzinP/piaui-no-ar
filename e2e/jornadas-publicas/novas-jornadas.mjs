import { expect } from '@playwright/test'
import { abrir, enderecoPublico, linkOficial, prazo, visivel } from './verificar-entrada.mjs'

const detran = 'https://portal.pi.gov.br/detran'
const govpi = 'https://pidigital.pi.gov.br'
const empresas = 'https://www.piauidigital.pi.gov.br'
const governo = 'https://www.pi.gov.br/'
const loginGovpi = 'https://login.pi.gov.br/auth/realms/pi/protocol/openid-connect/auth'
const getran = '/site/apps/veiculo/filtroplacarenavam-consultaveiculo.jsp'
const formularioGetran = [`https://www.pi.getran.com.br${getran}`, `https://getran.detran.pi.gov.br${getran}`]
const catalogoVeiculos = `${govpi}/app/catalog/list/transporte-e-veiculos`
const buscaCatalogo = `${govpi}/v1/search`
const fala = 'https://falabr.cgu.gov.br'
const informa = 'https://informabr.cgu.gov.br'
const orgaosBusca = 'https://api-laibr.cgu.gov.br/publico/busca/pedidos/orgaos'

const titulo = (page, name) => page.getByRole('heading', { name, exact: true }).filter({ visible: true }).first()
const link = (page, name) => page.getByRole('link', { name }).filter({ visible: true }).first()
const botao = (page, name) => page.getByRole('button', { name }).filter({ visible: true }).first()

async function licenciamento(page, { medir }) {
  const lista = `${detran}/servicos-de-veiculo/`
  const paginaEmissao = `${detran}/emissao-de-licenciamento/`
  let destino
  await medir('Abrir Serviços de Veículo', lista, 'Título Serviços de Veículo no catálogo do Detran-PI.', async etapa => {
    await abrir(page, lista, etapa)
    await visivel(titulo(page, 'Serviços de Veículo'))
  })
  await medir('Localizar Emissão de Licenciamento', lista, 'Link Emissão de Licenciamento e destino oficial identificados.', async etapa => {
    destino = await linkOficial(page,
      link(page, /Emissão de Licenciamento$/i),
      [...formularioGetran, paginaEmissao])
    etapa.urlDestino = enderecoPublico(destino)
  })
  await medir('Verificar o formulário de licenciamento', destino ?? paginaEmissao,
    'Formulário de débitos e licenciamento com Placa, RENAVAM e botão Consultar.', async etapa => {
      await abrir(page, destino.href, etapa)
      const moldura = page.locator(`iframe[src*="${getran}"]`).first()
      const placa = tela => tela.getByRole('textbox', { name: /placa/i })
      await expect.poll(async () => await placa(page).isVisible() || await moldura.isVisible(), { timeout: prazo }).toBe(true)
      let tela = page
      if (await moldura.isVisible()) {
        const url = new URL(await moldura.getAttribute('src'), page.url())
        if (!formularioGetran.includes(enderecoPublico(url))) throw new Error('Origem inesperada no iframe.')
        etapa.urlDestino = enderecoPublico(url)
        tela = moldura.contentFrame()
      }
      await visivel(placa(tela), tela.getByRole('textbox', { name: /renavam/i }), botao(tela, /^Consultar$/i))
      etapa.detalhe += tela === page ? ' Controles na página principal.' : ' Controles renderizados no iframe.'
    }, formularioGetran)
}

async function ipva(page, { medir }) {
  const catalogo = `${empresas}/portal/servico/sefaz-ipva`
  const consulta = 'https://webas.sefaz.pi.gov.br/dar-ipva/'
  let destino
  await medir('Abrir SEFAZ – IPVA', catalogo, 'Título SEFAZ – IPVA no catálogo do Gov.pi Empresas.', async etapa => {
    await abrir(page, catalogo, etapa)
    await visivel(titulo(page, /SEFAZ\s*[–-]\s*IPVA/i))
  })
  await medir('Localizar a opção Pagamento', catalogo, 'A opção Pagamento aponta para a consulta DAR-IPVA.', async etapa => {
    const opcao = botao(page, /^Pagamento\b/i)
    await visivel(opcao)
    const acao = await opcao.evaluate(ele => ele.form?.action ?? ele.closest('a')?.href)
    if (!acao || enderecoPublico(acao) !== consulta) throw new Error('Destino da consulta mudou.')
    destino = enderecoPublico(acao)
    etapa.urlDestino = destino
  })
  await medir('Verificar a entrada Consultar IPVA', consulta,
    'Título Consultar IPVA, campos Placa e Renavam e controle Consultar renderizados.', async etapa => {
      // O botão do catálogo usa POST. A mesma entrada oferece uma navegação pública por GET.
      await abrir(page, destino, etapa)
      await visivel(titulo(page, 'Consultar IPVA'), page.getByRole('textbox', { name: /placa/i }),
        page.getByRole('textbox', { name: /renavam/i }), botao(page, /^Consultar$/i))
    })
}

function consultaCidadao(pedido) {
  if (pedido.method() !== 'POST' || pedido.url() !== buscaCatalogo ||
    !['fetch', 'xhr'].includes(pedido.resourceType())) return false
  let dados
  try {
    dados = pedido.postDataJSON()
  } catch {
    return false
  }
  return dados && Object.keys(dados).length === 3 && dados.category === 'transporte-e-veiculos' &&
    dados.from === 0 && Array.isArray(dados.groups) && dados.groups.length === 1 && dados.groups[0] === 'CATALOG'
}

async function cidadao(page, { medir }) {
  const catalogo = `${govpi}/app/catalog`
  const ficha = `${govpi}/app/catalog/transporte-e-veiculos/consultar-meus-veiculos`
  let categoria
  await medir('Abrir catálogo do Gov.pi Cidadão', catalogo, 'Atalho público de transporte e veículos do Detran no catálogo.', async etapa => {
    await abrir(page, catalogo, etapa)
    categoria = await linkOficial(page, link(page, /serviços de transporte e veículos do detran/i), [catalogoVeiculos])
  })
  await medir('Localizar Consultar Meus Veículos no catálogo', catalogoVeiculos,
    'Serviço Consultar Meus Veículos encontrado na categoria Transporte e Veículos.', async etapa => {
      await abrir(page, categoria.href, etapa)
      await visivel(titulo(page, /^Consultar Meus Veículos$/i))
    }, [buscaCatalogo])
  await medir('Abrir ficha e verificar Acessar Serviço Digital', ficha,
    'Ficha Consultar Meus Veículos com botão Acessar Serviço Digital.', async () => {
      await titulo(page, /^Consultar Meus Veículos$/i).click({ timeout: prazo })
      await expect(page).toHaveURL(ficha, { timeout: prazo })
      await visivel(page.getByText(/^Consultar Meus Veículos$/i).filter({ visible: true }).first(),
        botao(page, /^Acessar Serviço Digital(?::\s*Consultar Meus Veículos)?$/i))
    })
}

async function aberturaEmpresa(page, { medir }) {
  const entrada = `${empresas}/`
  const ficha = `${empresas}/portal/servico/abertura-de-empresa`
  let destino
  await medir('Abrir Serviços integrados do Gov.pi Empresas', entrada,
    'Seção Serviços integrados visível na página inicial do Gov.pi Empresas.', async etapa => {
      await abrir(page, entrada, etapa)
      await visivel(titulo(page, 'Serviços integrados'))
    })
  await medir('Localizar Abertura de Empresa', entrada, 'Cartão Abertura de Empresa com acesso à ficha oficial.', async etapa => {
    const cartao = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Abertura de Empresa', exact: true }) })
    destino = await linkOficial(page, link(cartao, /^Acessar o Serviço$/i), [ficha])
    etapa.urlDestino = enderecoPublico(destino)
  })
  await medir('Verificar a entrada de Abertura de Empresa', ficha,
    'Título Abertura de Empresa com opções públicas Abertura de Matriz e Abertura de Startup.', async etapa => {
      await abrir(page, destino.href, etapa)
      await visivel(titulo(page, 'Abertura de Empresa'), botao(page, /^Abertura de Matriz\b/i),
        botao(page, /^Abertura de Startup\b/i))
    })
}

async function saude(page, { medir }) {
  const app = 'https://app.piauisaudedigital.com.br/'
  let entradaHttp
  await medir('Abrir o aplicativo web do Piauí Saúde Digital', app,
    'Aplicativo web abriu e encaminhou para a rota pública de login.', async etapa => {
      await abrir(page, app, etapa)
      await expect(page).toHaveURL(`${app}auth/login`, { timeout: prazo })
      entradaHttp = etapa.http
    })
  await medir('Verificar os controles de login do Piauí Saúde Digital', `${app}auth/login`,
    'Tela de login com Sign in with Gov.br e Sign in Piauí Saúde Digital.', async etapa => {
      etapa.http = entradaHttp
      await visivel(botao(page, /sign in with gov\.br|entrar com gov\.br/i),
        botao(page, /sign in piauí saúde digital|entrar com piauí saúde digital/i))
    })
}

async function contracheque(page, { medir }) {
  const perfil = `${govpi}/app/app-perfil-servidor`
  let destino
  await medir('Localizar Contracheque Online no portal do Governo', governo,
    'Atalho Contracheque Online aponta para o perfil do servidor no Gov.pi Cidadão.', async etapa => {
      await abrir(page, governo, etapa)
      destino = await linkOficial(page, link(page, /^Contracheque Online$/i), [perfil])
      etapa.urlDestino = enderecoPublico(destino)
    })
  await medir('Verificar a entrada oficial do Contracheque Online', perfil,
    'Perfil do servidor redirecionou para a entrada Gov.pi, com controles CPF e Senha.', async etapa => {
      // O atalho público pode carregar parâmetros transitórios. Navega pelo endereço estável.
      await abrir(page, enderecoPublico(destino), etapa)
      await expect.poll(() => enderecoPublico(page.url()), { timeout: prazo }).toBe(loginGovpi)
      etapa.urlDestino = enderecoPublico(page.url())
      await visivel(page.getByLabel(/^CPF$/i), page.getByLabel(/^Senha$/i))
    }, [loginGovpi])
}

async function acessoInformacao(page, { medir, rede }) {
  const inicio = `${fala}/v2/`
  const transicao = `${fala}/web/cidadao/novo-informa-br`
  const busca = `${informa}/busca`
  let atalho
  let destino
  await medir('Abrir Acesso à Informação no Fala.BR', inicio,
    'Opção Pedido de Acesso à Informação no Fala.BR.', async etapa => {
      await abrir(page, inicio, etapa)
      atalho = await linkOficial(page, link(page, /^Pedido de Acesso à Informação/i),
        [`${fala}/web/manifestacao/selecionarsubtipoformulario`, transicao])
    })
  await medir('Verificar a transição do Fala.BR para o Informa.BR', transicao,
    'Aviso oficial de migração e botão Acessar o Informa.BR.', async etapa => {
      await abrir(page, atalho.href, etapa)
      await expect(page).toHaveURL(transicao, { timeout: prazo })
      await visivel(page.getByText(/Acesso à informação agora é no Informa\.BR/i).first(),
        botao(page, /^Acessar o Informa\.BR$/i))
    })
  await medir('Localizar a Busca LAI no Informa.BR', `${informa}/`,
    'A transição abriu o Informa.BR e apresentou o link Busca LAI.', async etapa => {
      await botao(page, /^Acessar o Informa\.BR$/i).click({ timeout: prazo })
      await expect.poll(() => new URL(page.url()).origin, { timeout: prazo }).toBe(informa)
      destino = await linkOficial(page, link(page, /^Busca LAI: consulte pedidos já respondidos/i), [busca])
      etapa.urlDestino = enderecoPublico(destino)
    }, [`${informa}/pagina-nao-encontrada`, 'https://api-laibr.cgu.gov.br/cms/publico/home'])
  await medir('Abrir a tela pública Busca LAI', busca,
    'Título Busca LAI, campo público de pesquisa e controle Buscar renderizados.', async etapa => {
      await abrir(page, destino.href, etapa)
      await visivel(titulo(page, 'Busca LAI'), page.getByRole('searchbox'), botao(page, /^Buscar$/i))
    }, [orgaosBusca])
  await medir('Verificar a resposta do filtro público de órgãos', busca,
    'A carga pública dos órgãos deve retornar uma resposta JSON bem-sucedida.', async etapa => {
      await expect.poll(() => rede.get(orgaosBusca), { timeout: prazo }).toBeDefined()
      const resposta = rede.get(orgaosBusca)
      etapa.urlEvidencia = orgaosBusca
      etapa.http = resposta.http ?? null
      expect(resposta.http).toBe(200)
      expect(resposta.tipoConteudo).toMatch(/application\/json/i)
      etapa.detalhe = 'A consulta pública que carrega o filtro de órgãos respondeu HTTP 200.'
    }, [orgaosBusca])
}

export const novasJornadas = [
  { id: 'detran-veiculos', verificar: licenciamento },
  { id: 'sefaz-ipva', verificar: ipva },
  { id: 'govpi', verificar: cidadao, consultaPublica: consultaCidadao },
  { id: 'govpi-empresas', verificar: aberturaEmpresa },
  { id: 'piaui-saude-digital', verificar: saude },
  { id: 'portal-servidor', verificar: contracheque },
  { id: 'fala-br', verificar: acessoInformacao },
]
