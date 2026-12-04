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
              duracaoMs: resultado?.duration ?? null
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
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Piauí no Ar API ouvindo na porta ${PORT}`);
});
