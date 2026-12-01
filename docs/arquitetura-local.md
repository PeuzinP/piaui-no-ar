# Arquitetura local — Piauí no Ar

## Visão geral

O Piauí no Ar é um projeto independente e educacional. Nesta etapa, ele possui
uma interface web em React e uma API em Node.js com Express. As duas partes são
executadas localmente, em processos separados.

```text
Navegador
   |
   v
Front-end React + Vite (porta 5173, normalmente)
   |
   | /api/*
   v
Back-end Node.js + Express (porta 3000)
```

O Vite recebe as chamadas iniciadas por `/api` e as encaminha para o Express.
Por isso, o front-end pode solicitar `/api/services` sem precisar escrever a
porta do back-end no código da tela.

## Pastas do projeto

- `backend/`: contém a API Node.js com Express.
  - `server.js`: cria o servidor, define as rotas e contém a lista local de
    serviços.
  - `package.json`: registra a dependência `express` e o comando para iniciar a
    API.

- `frontend/`: contém a interface React criada com Vite.
  - `src/`: código da interface, incluindo o componente principal e os estilos.
  - `public/`: arquivos estáticos, como ícones.
  - `vite.config.js`: configuração do Vite, incluindo o proxy para a API.
  - `package.json`: dependências e comandos do front-end.

- `docs/`: guarda a documentação do projeto. Este arquivo descreve a arquitetura
  local atual.

## Endpoints da API

Com o back-end em execução, a API oferece os seguintes caminhos:

| Caminho | Finalidade |
| --- | --- |
| `GET /health` | Informa que a API está respondendo e devolve um status, o nome da aplicação e um horário. |
| `GET /api/services` | Devolve a lista estática de serviços exibida pelo front-end. |

## Proxy entre Vite e Express

No arquivo `frontend/vite.config.js`, o Vite está configurado para encaminhar
qualquer caminho iniciado por `/api` para `http://localhost:3000`.

Exemplo do fluxo atual:

1. A interface React chama `fetch('/api/services')`.
2. O servidor de desenvolvimento do Vite recebe essa chamada.
3. O Vite encaminha a chamada ao Express em `http://localhost:3000/api/services`.
4. O Express devolve a lista estática de serviços.

O endpoint `/health` não faz parte desse proxy, pois ele não começa com `/api`.
Ele pode ser acessado diretamente na porta da API durante o desenvolvimento.

## Como iniciar localmente

Use dois terminais separados, a partir da pasta raiz do projeto.

No primeiro terminal, inicie o back-end:

```powershell
cd backend
npm start
```

O Express ficará disponível em `http://localhost:3000`.

No segundo terminal, inicie o front-end:

```powershell
cd frontend
npm run dev
```

O Vite mostrará no terminal o endereço local da interface, normalmente
`http://localhost:5173`.

## Limites desta etapa

- A lista de serviços é estática e fica no código do back-end.
- Ainda não há banco de dados.
- Ainda não há checagens automáticas de disponibilidade.
- O projeto não consulta portais públicos para produzir os dados exibidos.
- O Piauí no Ar é independente e não possui vínculo oficial com o Governo do
  Piauí.
