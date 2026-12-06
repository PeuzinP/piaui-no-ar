import { expect, test } from '@playwright/test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdir, rename, writeFile } from 'node:fs/promises'

const roteiros = [
  ['govpi', ['Abrir página inicial', 'Fazer login', 'Avançar até o formulário de solicitação']],
  ['piaui-saude-digital', ['Abrir portal de saúde', 'Entrar na área de atendimento', 'Listar opções de consulta']],
  ['detran-cnh', ['Abrir serviços de habilitação', 'Selecionar renovação de CNH', 'Abrir início da solicitação']],
  ['detran-veiculos', ['Abrir serviços de veículos', 'Selecionar licenciamento', 'Abrir formulário de consulta']],
  ['sefaz-ipva', ['Abrir consulta de IPVA', 'Preencher dados de teste', 'Exibir resultado de teste']],
  ['portal-servidor', ['Abrir Portal do Servidor', 'Fazer login', 'Abrir área de contracheques']],
  ['govpi-empresas', ['Abrir Gov.pi Empresas', 'Buscar serviço', 'Exibir detalhes do serviço']],
  ['transparencia', ['Abrir Portal da Transparência', 'Selecionar despesas', 'Carregar resultados']],
  ['diario-oficial', ['Abrir Diário Oficial', 'Selecionar edição', 'Abrir visualização da edição']],
  ['fala-br', ['Abrir Fala.BR', 'Selecionar acesso à informação', 'Abrir início da solicitação']],
]

test('executa as dez jornadas locais e grava os relatórios', async ({ request }) => {
  let tentativasFormulario = 0

  const servidor = createServer((req, res) => {
    const [id, etapa] = (req.url ?? '').split('/').slice(1)
    const roteiro = roteiros.find(([chave]) => chave === id)
    const indice = Number(etapa)

    if (req.method !== 'GET' || !roteiro || !Number.isInteger(indice) ||
        indice < 0 || indice >= roteiro[1].length) {
      res.writeHead(404).end()
      return
    }

    if (id === 'govpi' && indice === 2 && ++tentativasFormulario < 3) {
      res.writeHead(504).end('Falha programada de teste')
      return
    }

    res.writeHead(200).end(roteiro[1][indice])
  })

  servidor.listen(0, '127.0.0.1')
  await once(servidor, 'listening')
  const origem = `http://127.0.0.1:${servidor.address().port}`
  const jornadas = []

  try {
    for (const [id, nomes] of roteiros) {
      const etapas = []

      await test.step(id, async () => {
        for (const [indice, nome] of nomes.entries()) {
          const tentativas = []
          const esperado = id === 'govpi' && indice === 2 ? [504, 504, 200] : [200]

          for (let tentativa = 0; tentativa < esperado.length; tentativa++) {
            const inicio = performance.now()
            const resposta = await request.get(`${origem}/${id}/${indice}`)

            tentativas.push({
              passou: resposta.ok(),
              http: resposta.status(),
              duracaoMs: Math.round(performance.now() - inicio),
            })

            if (resposta.ok()) break
          }

          expect(tentativas.map(item => item.http), `${id}: ${nome}`).toEqual(esperado)
          etapas.push({ nome, tentativas })
        }
      })

      jornadas.push({
        id,
        origem: 'aplicacao-local-de-teste',
        executadoEm: new Date().toISOString(),
        etapas,
      })
    }

    expect(jornadas).toHaveLength(10)

    const pasta = new URL('../../backend/data/', import.meta.url)
    const temporario = new URL('jornada-demo.tmp', pasta)
    await mkdir(pasta, { recursive: true })
    await writeFile(temporario, JSON.stringify({ jornadas }, null, 2), 'utf8')
    await rename(temporario, new URL('jornada-demo.json', pasta))
  } finally {
    await new Promise(resolve => servidor.close(resolve))
  }
})