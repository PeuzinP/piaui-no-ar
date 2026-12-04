import express from 'express';

const app = express();
const PORT = process.env.PORT || 3000;

const services = [
  {
    id: 'govpi',
    category: 'Serviços gerais',
    name: 'Portal de Serviços Gov.pi',
    url: 'https://pidigital.pi.gov.br/',
    status: 'not_checked'
  },
  {
    id: 'piaui-saude-digital',
    category: 'Saúde',
    name: 'Piauí Saúde Digital',
    url: 'https://app.piauisaudedigital.com.br/',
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

app.get('/api/services', (_req, res) => {
  res.json(services);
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
let cacheGithub = null;
let cacheGithubAte = 0;
let consultaGithub = null;

app.get('/api/github-actions', async (_req, res) => {
  if (cacheGithub && Date.now() < cacheGithubAte) {
    return res.json(cacheGithub);
  }

  if (!consultaGithub) {
    consultaGithub = (async () => {
      const url = 'https://api.github.com/repos/PeuzinP/piaui-no-ar/actions/workflows/jornada.yml/runs?branch=main&per_page=1';
      const resposta = await fetch(url, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Piaui-no-Ar'
        },
        signal: AbortSignal.timeout(10000)
      });

      if (!resposta.ok) {
        throw new Error(`GitHub respondeu HTTP ${resposta.status}`);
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

      cacheGithub = resultado;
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
    res.status(503).json({
      disponivel: false,
      motivo: 'Não foi possível consultar o GitHub Actions agora.'
    });
  }
});
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Piauí no Ar API ouvindo na porta ${PORT}`);
});
