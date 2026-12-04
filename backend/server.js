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

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Piauí no Ar API ouvindo na porta ${PORT}`);
});
