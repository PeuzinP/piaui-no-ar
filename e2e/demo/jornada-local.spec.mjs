import { expect, test } from '@playwright/test'
import { createServer } from 'node:http'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { once } from 'node:events'

test('mede a falha e recuperação do formulário em aplicação local', async ({ request }) => {
  let tentativasFormulario = 0

  const servidor = createServer((req, res) => {
    if (req.url === '/' && req.method === 'GET') {
      res.writeHead(200).end('Página inicial de teste')
    } else if (req.url === '/login' && req.method === 'POST') {
      res.writeHead(200).end('Login de teste')
    } else if (req.url === '/formulario' && req.method === 'GET') {
      tentativasFormulario++
      res.writeHead(tentativasFormulario < 3 ? 504 : 200).end('Formulário de teste')
    } else {
      res.writeHead(404).end()
    }
  })

  servidor.listen(0, '127.0.0.1')
  await once(servidor, 'listening')
  const origem = `http://127.0.0.1:${servidor.address().port}`

  async function medir(caminho, metodo = 'GET') {
    const inicio = performance.now()
    const resposta = await request.fetch(origem + caminho, { method: metodo })
    return {
      passou: resposta.ok(),
      http: resposta.status(),
      duracaoMs: Math.round(performance.now() - inicio),
    }
  }

  try {
    const pagina = await medir('/')
    const login = await medir('/login', 'POST')
    const formulario = [await medir('/formulario'), await medir('/formulario'), await medir('/formulario')]

    expect(pagina.http).toBe(200)
    expect(login.http).toBe(200)
    expect(formulario.map(tentativa => tentativa.http)).toEqual([504, 504, 200])

    const relatorio = {
      origem: 'aplicacao-local-de-teste',
      executadoEm: new Date().toISOString(),
      etapas: [
        { nome: 'Abrir página inicial', tentativas: [pagina] },
        { nome: 'Fazer login', tentativas: [login] },
        { nome: 'Avançar até o formulário de solicitação', tentativas: formulario },
      ],
    }

    const pasta = new URL('../../backend/data/', import.meta.url)
    const pendente = new URL('jornada-demo.tmp', pasta)
    await mkdir(pasta, { recursive: true })
    await writeFile(pendente, JSON.stringify(relatorio, null, 2), 'utf8')
    await rename(pendente, new URL('jornada-demo.json', pasta))
  } finally {
    await new Promise(resolve => servidor.close(resolve))
  }
})