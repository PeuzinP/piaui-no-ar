import { readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

export const pastaDados = process.env.PIAUI_DATA_DIR
  ? pathToFileURL(resolve(process.env.PIAUI_DATA_DIR) + sep)
  : new URL('./data/', import.meta.url)

export const jornadas = {
  'detran-cnh': {
    nome: 'Renovação de CNH',
    url: 'https://portal.pi.gov.br/detran/servicos-de-cnh/',
    sucesso: 'Verificada até a entrada',
    passos: ['Abrir o catálogo de Serviços de CNH do Detran-PI.',
      'Localizar e abrir o link Renovação de CNH.', 'Verificar se a tela de entrada carrega.'],
  },
  'diario-oficial': {
    nome: 'Diário Oficial',
    url: 'https://www.diario.pi.gov.br/doe/',
    sucesso: 'Entrega do PDF verificada',
    passos: ['Abrir o portal do Diário Oficial.', 'Localizar uma edição na listagem pública.',
      'Abrir o PDF e verificar se o arquivo começa a carregar.'],
  },
  transparencia: {
    nome: 'Portal da Transparência',
    url: 'https://transparencia.pi.gov.br/',
    sucesso: 'Consulta filtrada verificada',
    passos: ['Abrir o Portal da Transparência e selecionar Despesas.',
      'Selecionar exercício 2024, dezembro a dezembro, e Secretaria da Educação.',
      'Verificar a exibição de registros do órgão no período selecionado.'],
  },
  'detran-veiculos': {
    nome: 'Emissão de Licenciamento',
    url: 'https://portal.pi.gov.br/detran/servicos-de-veiculo/',
    sucesso: 'Formulário de licenciamento verificado',
    passos: ['Abrir Serviços de Veículo no Detran-PI.', 'Seguir Emissão de Licenciamento.',
      'Verificar a exibição de Placa, RENAVAM e Consultar na página ou no iframe.'],
  },
  'sefaz-ipva': {
    nome: 'Consulta de IPVA',
    url: 'https://www.piauidigital.pi.gov.br/portal/servico/sefaz-ipva',
    sucesso: 'Entrada da consulta de IPVA verificada',
    passos: ['Abrir SEFAZ – IPVA no Gov.pi Empresas.', 'Seguir a opção Pagamento até o DAR-IPVA.',
      'Verificar a exibição da tela Consultar IPVA.'],
  },
  govpi: {
    nome: 'Consultar Meus Veículos',
    url: 'https://pidigital.pi.gov.br/app/catalog',
    sucesso: 'Ficha Consultar Meus Veículos verificada',
    passos: ['Abrir o catálogo do Gov.pi Cidadão.', 'Localizar Consultar Meus Veículos em Transporte e Veículos.',
      'Abrir a ficha e verificar a exibição de Acessar Serviço Digital.'],
  },
  'govpi-empresas': {
    nome: 'Abertura de Empresa',
    url: 'https://www.piauidigital.pi.gov.br/',
    sucesso: 'Entrada de Abertura de Empresa verificada',
    passos: ['Abrir o Gov.pi Empresas e localizar Serviços integrados.', 'Abrir Abertura de Empresa.',
      'Verificar a exibição das opções Abertura de Matriz e Abertura de Startup.'],
  },
  'piaui-saude-digital': {
    nome: 'Piauí Saúde Digital',
    url: 'https://app.piauisaudedigital.com.br/',
    sucesso: 'Tela de login verificada',
    passos: ['Abrir o aplicativo web Piauí Saúde Digital.',
      'Verificar a tela pública de entrada e suas opções de login.'],
  },
  'portal-servidor': {
    nome: 'Contracheque Online',
    url: 'https://www.pi.gov.br/',
    sucesso: 'Entrada do Contracheque Online verificada',
    passos: ['Abrir o portal oficial do Governo do Piauí.', 'Seguir Contracheque Online até o perfil do servidor.',
      'Verificar a tela pública de entrada do Gov.pi.'],
  },
  'fala-br': {
    nome: 'Acesso à informação · Informa.BR',
    url: 'https://falabr.cgu.gov.br/v2/',
    sucesso: 'Busca pública de acesso à informação verificada',
    passos: ['Abrir Acesso à Informação no Fala.BR e seguir a transição para o Informa.BR.',
      'Abrir Busca LAI.', 'Verificar o campo de pesquisa e a disponibilidade do filtro de órgãos.'],
  },
}

export async function lerResultado(id) {
  const arquivo = new URL(`jornada-publica-${id}.json`, pastaDados)
  return normalizarRelatorio(JSON.parse(await readFile(arquivo, 'utf8')))
}

function normalizarRelatorio(relatorio) {
  const falha = relatorio.etapas.find(etapa => !etapa.passou)
  const codigo = falha?.codigoErro ?? falha?.detalhe?.match(/\b(ERR_[A-Z0-9_]+)\b/)?.[1]
  const http = falha?.http
  const resultado = relatorio.resultado ?? (
    relatorio.concluida ? 'sucesso'
      : [401, 403, 429].includes(http) ? 'bloqueio_monitor'
        : http >= 500 || codigo === 'ERR_CERT_DATE_INVALID' ? 'falha_servico'
          : http === 404 || http === 200 ? 'mudanca_interface' : 'inconclusiva'
  )
  return {
    ...relatorio,
    resultado,
    duracaoMs: relatorio.duracaoMs ?? relatorio.etapas.reduce((total, etapa) => total + (etapa.duracaoMs ?? 0), 0),
    ultimaEtapaBemSucedida: relatorio.etapas.findLast(etapa => etapa.passou)?.nome ?? null,
    primeiraEtapaComFalha: falha?.nome ?? null,
    evidencia: falha ? { ...falha, codigoErro: codigo } : null,
  }
}

export async function lerExecucoes(id) {
  try {
    const dados = await readFile(new URL(`jornada-publica-${id}.ndjson`, pastaDados), 'utf8')
    return dados.trim().split('\n').filter(Boolean).map(linha => normalizarRelatorio(JSON.parse(linha)))
  } catch (erro) {
    if (erro.code === 'ENOENT') return []
    throw erro
  }
}

export function agruparIncidentesJornada(id, execucoes) {
  const distintas = new Map(execucoes.map(item => [item.executadoEm, item]))
  const ordenadas = [...distintas.values()].sort((a, b) => Date.parse(a.executadoEm) - Date.parse(b.executadoEm))
  const incidentes = []
  let confirmado
  let candidato
  for (const execucao of ordenadas) {
    if (execucao.resultado === 'sucesso') {
      if (confirmado) {
        confirmado.estado = 'recuperado'
        confirmado.recuperadoEm = execucao.executadoEm
      }
      candidato = confirmado = null
    } else if (execucao.resultado === 'falha_servico' && execucao.evidencia) {
      const { nome, codigoErro, http } = execucao.evidencia
      const assinatura = JSON.stringify([nome, codigoErro ?? http])
      if (confirmado?.assinatura === assinatura) {
        confirmado.falhasConsecutivas += 1
        confirmado.ultimaFalhaEm = execucao.executadoEm
        confirmado.execucao = execucao
        candidato = null
      } else if (candidato?.assinatura === assinatura) {
        if (confirmado) confirmado.estado = 'substituido'
        confirmado = {
          id, chave: `jornada-${id}-${candidato.execucao.executadoEm}`, canal: 'jornada', estado: 'aberto',
          nome: jornadas[id].nome, detectadoEm: candidato.execucao.executadoEm,
          confirmadoEm: execucao.executadoEm, ultimaFalhaEm: execucao.executadoEm,
          falhasConsecutivas: 2, execucao, assinatura,
        }
        incidentes.push(confirmado)
        candidato = null
      } else {
        candidato = { assinatura, execucao }
      }
    } else {
      candidato = null
    }
  }
  return incidentes.reverse()
}

export function incidenteSimulado(agora = Date.now()) {
  const id = 'detran-cnh'
  const etapas = [
    { nome: 'Abrir o catálogo oficial de CNH', passou: true, http: 200, duracaoMs: 499 },
    { nome: 'Localizar o link de renovação', passou: true, duracaoMs: 10 },
    { nome: 'Abrir renovação e verificar a entrada', passou: false, duracaoMs: 157,
      codigoErro: 'ERR_CERT_DATE_INVALID',
      url: 'https://app-portal-detran-renovacao.etipi.pi.gov.br/',
      detalhe: 'O navegador interrompeu a conexão TLS antes de exibir a entrada.' },
  ]
  const execucoes = [30, 0].map(minutos => normalizarRelatorio({
    id, origem: 'simulacao-local', concluida: false, etapas,
    executadoEm: new Date(agora - minutos * 60_000).toISOString(),
  }))
  const [incidente] = agruparIncidentesJornada(id, execucoes)
  return { ...incidente, simulado: true, chave: 'demo-renovacao-cnh' }
}
