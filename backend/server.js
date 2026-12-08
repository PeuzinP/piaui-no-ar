import { agruparIncidentes } from './incidentes.mjs';
import { agruparIncidentesJornada, incidenteSimulado, jornadas, lerExecucoes, lerResultado, pastaDados } from './jornadas.mjs';
import { estadoRascunho, gerarRascunho } from './ouvidoria.mjs';
import express from 'express';

const app = express();
const PORT = process.env.PORT || 3000;
const servidorLegado = 'https://portaldoservidor.pi.gov.br/';

const services = [
  {
    id: 'govpi',
    category: 'Serviços gerais',
    name: 'Portal de Serviços Gov.pi',
    description: 'Encontre e solicite serviços digitais de órgãos do Governo do Piauí.',
    url: 'https://pidigital.pi.gov.br/',
    status: 'not_checked'
  },
  {
    id: 'piaui-saude-digital',
    category: 'Saúde',
    name: 'Piauí Saúde Digital',
    description: 'Acesse serviços de saúde digital, incluindo consultas médicas pelo celular.',
    url: 'https://app.piauisaudedigital.com.br/',
    status: 'not_checked'
  },
  {
    id: 'detran-cnh',
    category: 'Trânsito',
    name: 'Serviços de CNH',
    description: 'Renovação, segunda via e processos.',
    url: 'https://portal.pi.gov.br/detran/servicos-de-cnh/',
    status: 'not_checked'
  },
  {
    id: 'detran-veiculos',
    category: 'Trânsito',
    name: 'Licenciamento e CRLV',
    description: 'Consulte os serviços de veículo do Detran.',
    url: 'https://portal.pi.gov.br/detran/',
    status: 'not_checked'
  },
  {
    id: 'sefaz-ipva',
    category: 'Tributos',
    name: 'Consulta de IPVA',
    description: 'Consulte notificações e emissão de guias.',
    url: 'https://www.piauidigital.pi.gov.br/portal/servico/sefaz-ipva',
    status: 'not_checked'
  },
  {
    id: 'portal-servidor',
    category: 'Servidor',
    name: 'Portal do Servidor',
    description: 'Contracheques e informações funcionais.',
    url: 'https://pidigital.pi.gov.br/app/app-perfil-servidor',
    status: 'not_checked'
  },
  {
    id: 'govpi-empresas',
    category: 'Empresas',
    name: 'Gov.pi Empresas',
    description: 'Serviços estaduais para empresas.',
    url: 'https://www.piauidigital.pi.gov.br/',
    status: 'not_checked'
  },
  {
    id: 'transparencia',
    category: 'Transparência',
    name: 'Portal da Transparência',
    description: 'Receitas, despesas e dados públicos.',
    url: 'https://transparencia.pi.gov.br/',
    status: 'not_checked'
  },
  {
    id: 'diario-oficial',
    category: 'Transparência',
    name: 'Diário Oficial',
    description: 'Edições e atos oficiais do Piauí.',
    url: 'https://www.diario.pi.gov.br/',
    status: 'not_checked'
  },
  {
    id: 'fala-br',
    category: 'Transparência',
    name: 'Acesso à informação',
    description: 'Acompanhe a entrada da busca pública de acesso à informação no Informa.BR.',
    url: 'https://falabr.cgu.gov.br/',
    status: 'not_checked'
  }
];

app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    app: 'Piauí no Ar API',
    timestamp: new Date().toISOString()
  });
});

const { mkdir, readFile: lerChecagens, rename, writeFile } =
  await import('node:fs/promises');

const pastaChecagens = pastaDados;
const arquivoChecagens = new URL('ultimas-checagens.json', pastaChecagens);
const arquivoTemporario = new URL('ultimas-checagens.tmp', pastaChecagens);
const ultimasChecagens = new Map();
const falhasDeAtualizacao = new Map();
let filaDeGravacao = Promise.resolve();
let historicoChecagens = [];
let registrosSalvos = [];
const janelaHistoricoMs = 24 * 60 * 60 * 1000;

function filtrarHistorico(registros) {
  const limite = Date.now() - janelaHistoricoMs;
  return registros.filter(({ checkedAt }) => Date.parse(checkedAt) >= limite);
}

function atualizarChecagens(resultados) {
  for (const { id, ...resultado } of resultados) {
    ultimasChecagens.set(id, resultado);
  }
}

try {
  let registros = JSON.parse(await lerChecagens(arquivoChecagens, 'utf8'));
  if (!Array.isArray(registros)) {
    throw new Error('Formato inválido no arquivo de checagens.');
  }
  registros = registros.map(item => item.id === 'portal-servidor' && !item.urlChecada
    ? { ...item, id: 'portal-servidor-legado', urlChecada: servidorLegado }
    : item);
  atualizarChecagens(registros);
  registrosSalvos = registros;
  historicoChecagens = filtrarHistorico(registros);
} catch (erro) {
  if (erro.code !== 'ENOENT') {
    console.error('Não foi possível carregar as últimas checagens:', erro);
  }
}

function salvarChecagens(resultados) {
  const gravacao = filaDeGravacao.then(async () => {
    await mkdir(pastaChecagens, { recursive: true });
    const todos = [...registrosSalvos, ...resultados];
    const historico = filtrarHistorico(todos);
    const ultimas = new Map(ultimasChecagens);

    for (const { id, ...resultado } of resultados) {
      ultimas.set(id, resultado);
    }

    // Mantém a última leitura de cada serviço, mesmo fora da janela do histórico.
    const idsComHistorico = new Set(historico.map(({ id }) => id));
    const ultimasAntigas = [...ultimas]
      .filter(([id]) => !idsComHistorico.has(id))
      .map(([id, resultado]) => ({ id, ...resultado }));

    // Guarda a abertura e a confirmação de incidentes ativos acima da janela exibida ao leitor.
    const preservadas = [];
    const recentes = new Set(historico);
    const antigas = new Set(ultimasAntigas.map(({ id, checkedAt }) => `${id} ${checkedAt}`));
    for (const { id } of services) {
      const checagens = todos.filter(checagem => checagem.id === id);
      const aberto = agruparIncidentes(checagens).find(item => item.estado === 'aberto');
      if (!aberto) continue;
      preservadas.push(...checagens.filter(item => !recentes.has(item) &&
        !antigas.has(`${id} ${item.checkedAt}`) &&
        (item.checkedAt >= aberto.detectadoEm || item.checkedAt === aberto.ultimoSucessoEm)));
    }

    const registros = [...preservadas, ...ultimasAntigas, ...historico];
    await writeFile(arquivoTemporario, JSON.stringify(registros, null, 2), 'utf8');
    await rename(arquivoTemporario, arquivoChecagens);
    historicoChecagens = historico;
    registrosSalvos = registros;
    atualizarChecagens(resultados);
  });

  filaDeGravacao = gravacao.catch(() => {});
  return gravacao;
}

async function checarServico(servico) {
  const inicio = performance.now();
  let status = 'offline';
  let httpStatus = null;
  let erroChecagem = null;

  try {
    const resposta = await fetch(servico.url, {
      signal: AbortSignal.timeout(10_000),
    });

    httpStatus = resposta.status;
    status = resposta.ok ? 'online' : 'offline';
    await resposta.body?.cancel();
  } catch (erro) {
    if (httpStatus === null) {
      erroChecagem = erro.cause?.code ?? erro.code ?? erro.name ?? 'UNKNOWN';
    }
  }

  return {
    urlChecada: servico.url,
    status,
    httpStatus,
    erroChecagem,
    responseTimeMs: Math.round(performance.now() - inicio),
    checkedAt: new Date().toISOString(),
  };
}

app.get('/api/services', (_req, res) => {
  res.json(services.map((servico) => ({
    ...servico,
    ...ultimasChecagens.get(servico.id),
    falhaAtualizacao: falhasDeAtualizacao.get(servico.id) ?? null,
    jornadaPublica: jornadas[servico.id]?.sucesso ?? null,
  })));
});

let checagemEmAndamento;

function executarChecagens() {
  checagemEmAndamento ??= (async () => {
    const resultados = await Promise.all(services.map(async (servico) => ({
      id: servico.id,
      ...await checarServico(servico),
    })));
    // Sem resposta HTTP, a tentativa não substitui a última leitura confirmada.
    const leituras = resultados.filter(item => item.httpStatus != null);
    for (const tentativa of resultados) {
      if (tentativa.httpStatus == null) {
        falhasDeAtualizacao.set(tentativa.id, {
          tentadoEm: tentativa.checkedAt,
          codigo: tentativa.erroChecagem,
        });
      }
    }
    if (leituras.length) {
      await salvarChecagens(leituras);
      for (const leitura of leituras) falhasDeAtualizacao.delete(leitura.id);
    }
    return resultados;
  })().finally(() => {
    checagemEmAndamento = undefined;
  });

  return checagemEmAndamento;
}

async function exporIncidente(incidente) {
  const rascunho = gerarRascunho(incidente);
  return {
    ...incidente,
    ouvidoria: rascunho ? { ...rascunho, ...await estadoRascunho(rascunho) } : null,
  };
}

app.get('/api/incidentes/abertos', async (_req, res) => {
  if (process.env.FRONTEND_ORIGIN) {
    res.set('Access-Control-Allow-Origin', process.env.FRONTEND_ORIGIN);
  }

  const incidentes = [];

  for (const servico of services) {
    const checagens = registrosSalvos.filter(checagem => checagem.id === servico.id);
    const aberto = agruparIncidentes(checagens).find(incidente => incidente.estado === 'aberto');

    if (aberto) {
      incidentes.push({
        id: servico.id, nome: servico.name, url: servico.url, canal: 'pagina',
        chave: `pagina-${servico.id}-${aberto.detectadoEm}`, ...aberto,
      });
    }
  }

  const avisos = [];
  await Promise.all(Object.keys(jornadas).map(async id => {
    try {
      const execucoes = await lerExecucoes(id);
      const aberto = agruparIncidentesJornada(id, execucoes).find(item => item.estado === 'aberto');
      if (aberto) {
        const ultimaLeitura = execucoes.reduce((ultima, execucao) =>
          Date.parse(execucao.executadoEm) > Date.parse(ultima.executadoEm) ? execucao : ultima);
        const atual = Date.now() - Date.parse(aberto.ultimaFalhaEm) < 90 * 60_000
          && ultimaLeitura.executadoEm === aberto.ultimaFalhaEm;
        incidentes.push({ ...aberto, atual });
      }
    } catch (erro) {
      console.error(`Falha ao ler histórico de ${id}:`, erro.message);
      avisos.push(`Histórico de ${jornadas[id].nome} indisponível.`);
    }
  }));

  for (const incidente of incidentes) {
    incidente.atual ??= Date.now() - Date.parse(incidente.ultimaFalhaEm) < 30 * 60_000;
  }
  incidentes.sort((a, b) =>
    Number(Boolean(b.confirmadoEm && b.atual)) - Number(Boolean(a.confirmadoEm && a.atual)) ||
    Date.parse(b.ultimaFalhaEm) - Date.parse(a.ultimaFalhaEm));
  res.set('Cache-Control', 'no-store').json({ incidentes: await Promise.all(incidentes.map(exporIncidente)), avisos });
});

app.get('/api/ouvidoria/demo', (_req, res) => {
  if (process.env.FRONTEND_ORIGIN) {
    res.set('Access-Control-Allow-Origin', process.env.FRONTEND_ORIGIN);
  }
  const incidente = incidenteSimulado();
  const ouvidoria = { ...gerarRascunho(incidente), estado: 'rascunho_disponivel' };
  res.set('Cache-Control', 'no-store').json({ ...incidente, ouvidoria });
});

app.get('/api/services/:id/history', (req, res) => {
  if (process.env.FRONTEND_ORIGIN) {
    res.set('Access-Control-Allow-Origin', process.env.FRONTEND_ORIGIN);
  }

  const { id } = req.params;
  if (!services.some((servico) => servico.id === id)) {
    return res.status(404).json({ error: 'Serviço não encontrado.' });
  }

  const checagens = filtrarHistorico(historicoChecagens)
    .filter((registro) => registro.id === id)
    .reverse();

  res.json({
    id,
    janelaHoras: 24,
    total: checagens.length,
    checagens,
    incidentes: agruparIncidentes(checagens),
  });
});

app.post('/api/services/check', async (req, res) => {
  const ip = req.socket.remoteAddress;
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip)) {
    return res.sendStatus(403);
  }

  try {
    res.json(await executarChecagens());
  } catch (erro) {
    console.error('Não foi possível salvar as checagens:', erro);
    res.status(500).json({ error: 'Não foi possível salvar as checagens.' });
  }
});

app.get('/api/diagnostics', async (_req, res) => {
  try {
    const { readFile } = await import('node:fs/promises');
    const arquivo = new URL('../e2e/diagnostico/ultima-execucao.json', import.meta.url);
    const relatorio = JSON.parse(await readFile(arquivo, 'utf8'));

    const testes = [];

    function coletarTestes(suites) {
      for (const suite of suites || []) {
        for (const spec of suite.specs || []) {
          for (const teste of spec.tests || []) {
            const resultado = teste.results?.at(-1);
            testes.push({
              nome: spec.title,
              status: resultado?.status || 'unknown',
              duracaoMs: resultado?.duration ?? null,
              etapa: resultado?.steps?.find((step) => step.error)?.title ?? null,
              detalhe: resultado?.status === 'failed'
                ? resultado.error?.message?.includes('Serviço esperado no catálogo')
                  ? 'O serviço esperado não foi encontrado no catálogo recebido.'
                  : 'O teste falhou. Consulte o relatório local para investigar.'
                : null
            });
          }
        }
        coletarTestes(suite.suites);
      }
    }

    coletarTestes(relatorio.suites);

    res.json({
      disponivel: true,
      inicio: relatorio.stats?.startTime ?? null,
      duracaoMs: relatorio.stats?.duration ?? null,
      total: testes.length,
      testes
    });
  } catch (erro) {
    if (erro.code === 'ENOENT') {
      return res.json({ disponivel: false, motivo: 'Nenhuma execução local encontrada.' });
    }

    console.error('Erro ao ler diagnóstico:', erro.message);
    res.status(500).json({ erro: 'Não foi possível ler o diagnóstico local.' });
  }
});
const fsGithub = await import('node:fs/promises');
const pastaGithub = pastaDados;
const arquivoUltimoGithub = new URL('github-actions-ultimo.json', pastaGithub);
const temporarioGithub = new URL('github-actions-ultimo.tmp', pastaGithub);

async function carregarUltimoGithub() {
  try {
    const salvo = JSON.parse(await fsGithub.readFile(arquivoUltimoGithub, 'utf8'));
    return salvo?.disponivel === true ? salvo : null;
  } catch (erro) {
    if (erro.code !== 'ENOENT') {
      console.error('Não foi possível ler o último resultado do GitHub:', erro.message);
    }
    return null;
  }
}

async function salvarUltimoGithub(resultado) {
  try {
    await fsGithub.mkdir(pastaGithub, { recursive: true });
    await fsGithub.writeFile(temporarioGithub, JSON.stringify(resultado, null, 2), 'utf8');
    await fsGithub.rename(temporarioGithub, arquivoUltimoGithub);
  } catch (erro) {
    console.error('Não foi possível salvar o último resultado do GitHub:', erro.message);
  }
}

function consultarGithub(url, opcoes = {}) {
  const headers = new Headers(opcoes.headers);
  const token = process.env.GITHUB_ACTIONS_TOKEN?.trim();
  if (token) headers.set('Authorization', 'Bearer ' + token);

  return fetch(url, { ...opcoes, headers });
}

function responderComUltimoGithub(res) {
  return res.set('Cache-Control', 'no-store').json({
    ...cacheGithub,
    desatualizado: true,
    avisoAtualizacao: 'Última execução conhecida. A consulta ao GitHub Actions está temporariamente indisponível.',
  });
}

let cacheGithub = await carregarUltimoGithub();
let cacheGithubAte = 0;
let consultaGithub = null;
let falhaGithubAte = 0;

app.get('/api/github-actions', async (_req, res) => {
  if (process.env.GITHUB_ACTIONS_OFFLINE === '1') {
    return res.json({ disponivel: false, motivo: 'Consulta ao GitHub Actions desativada neste ambiente.' });
  }
  if (cacheGithub && Date.now() < cacheGithubAte) {
    return res.json(cacheGithub);
  }
    if (Date.now() < falhaGithubAte) {
      if (cacheGithub) return responderComUltimoGithub(res);
      return res.status(503).json({
        disponivel: false,
        motivo: 'A consulta ao GitHub Actions está temporariamente indisponível.'
      });
    }
  if (!consultaGithub) {
    consultaGithub = (async () => {
      const url = 'https://api.github.com/repos/PeuzinP/piaui-no-ar/actions/workflows/jornada.yml/runs?branch=main&per_page=1';
      const resposta = await consultarGithub(url, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Piaui-no-Ar'
        },
        signal: AbortSignal.timeout(10000)
      });

      if (!resposta.ok) {
        let aguardarAte = Date.now() + 5 * 60 * 1000;

        if (resposta.status === 403 || resposta.status === 429) {
          const retryAfter = resposta.headers.get('retry-after');
          const restante = resposta.headers.get('x-ratelimit-remaining');
          const reset = resposta.headers.get('x-ratelimit-reset');

          if (retryAfter && /^\d+$/.test(retryAfter)) {
            aguardarAte = Math.max(
              aguardarAte,
              Date.now() + Number(retryAfter) * 1000
            );
          }

          if (restante === '0' && reset && /^\d+$/.test(reset)) {
            aguardarAte = Math.max(aguardarAte, Number(reset) * 1000);
          }
        }

        const erro = new Error(`GitHub respondeu HTTP ${resposta.status}`);
        erro.aguardarAte = aguardarAte;
        throw erro;
      }

      const dados = await resposta.json();
      const execucao = dados.workflow_runs?.[0];

      const resultado = execucao
        ? {
            disponivel: true,
            nome: execucao.name,
            branch: execucao.head_branch,
            estado: execucao.status,
            resultado: execucao.conclusion,
            inicio: execucao.created_at,
            link: execucao.html_url
          }
        : { disponivel: false, motivo: 'Nenhuma execução encontrada.' };

      resultado.consultadoEm = new Date().toISOString();
      cacheGithub = resultado;
      await salvarUltimoGithub(resultado);
      cacheGithubAte = Date.now() + 5 * 60 * 1000;
      return resultado;
    })().finally(() => {
      consultaGithub = null;
    });
  }

  try {
    res.json(await consultaGithub);
  } catch (erro) {
    console.error('Erro ao consultar GitHub Actions:', erro.message);
    falhaGithubAte = Math.max(
      falhaGithubAte,
      erro.aguardarAte ?? Date.now() + 5 * 60 * 1000
    );
    if (cacheGithub) return responderComUltimoGithub(res);
    res.status(503).json({
      disponivel: false,
      motivo: 'Não foi possível consultar o GitHub Actions agora.'
    });
  }
});

app.get('/api/jornadas-publicas/:id', async (req, res) => {
  if (!Object.hasOwn(jornadas, req.params.id)) {
    return res.status(404).json({ motivo: 'Jornada pública não cadastrada.' });
  }
  if (process.env.FRONTEND_ORIGIN) {
    res.set('Access-Control-Allow-Origin', process.env.FRONTEND_ORIGIN);
  }

  try {
    const relatorio = await lerResultado(req.params.id);
    res.set('Cache-Control', 'no-store').json(relatorio);
  } catch (erro) {
    if (erro.code === 'ENOENT') {
      return res.status(404).json({ motivo: 'A jornada pública ainda não foi executada.' });
    }

    console.error('Erro ao ler relatório de jornada pública:', erro.message);
    res.status(500).json({ motivo: 'Não foi possível ler a jornada pública.' });
  }
});

app.get('/api/jornada-demo/:id', async (req, res) => {
  try {
    const arquivo = new URL('jornada-demo.json', pastaDados);
    const relatorio = JSON.parse(await lerChecagens(arquivo, 'utf8'));
    const jornada = relatorio.jornadas?.find(item => item.id === req.params.id);
    if (!jornada) {
      return res.status(404).json({ motivo: 'Ainda não há uma jornada local para este serviço.' });
    }

    res.set('Cache-Control', 'no-store').json(jornada);
  } catch (erro) {
    if (erro.code === 'ENOENT') {
      return res.status(404).json({ motivo: 'A jornada local ainda não foi executada.' });
    }
    console.error('Erro ao ler a jornada local:', erro);
    res.status(500).json({ motivo: 'Não foi possível ler o relatório da jornada.' });
  }
});

const servidor = app.listen(PORT, '0.0.0.0', () => {
  const intervaloMs = process.env.MONITOR_TESTE === '1' ? 60_000 : 15 * 60_000;
  console.log(`Piauí no Ar API ouvindo na porta ${servidor.address().port}`);

  if (process.env.MONITOR_AO_INICIAR === '1') {
    const agora = Date.now();
    const limite = 30 * 60_000;

    const precisaChecar = services.some(({ id }) => {
      const horario = Date.parse(ultimasChecagens.get(id)?.checkedAt);
      return !Number.isFinite(horario) || agora - horario >= limite;
    });

    if (precisaChecar) {
      executarChecagens().catch((erro) => {
        console.error('Falha na checagem inicial:', erro);
      });
    }
  }

  setInterval(() => {
    executarChecagens().catch((erro) => {
      console.error('Falha na checagem automática:', erro);
    });
  }, intervaloMs).unref();
});
