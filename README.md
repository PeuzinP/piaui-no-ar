# Piauí no Ar

Portal independente e educacional que reúne serviços digitais públicos do Piauí em um só lugar, facilitando o acesso do cidadão.

## Escopo atual

Esta primeira versão apresenta um catálogo estático de serviços digitais. O monitoramento de disponibilidade ainda não foi implementado: os serviços aparecem como “Ainda sem checagem”, e o projeto não faz requisições automáticas aos portais listados.

## Tecnologias

- React e Vite
- Node.js e Express
- Docker e Docker Compose

## Executar localmente com Docker

Pré-requisito: Docker Desktop instalado e em execução.

Na raiz do projeto, execute:

```powershell
docker compose up --build -d
```

Acesse:

- Interface: <http://localhost:5173>
- Saúde da API: <http://localhost:3000/health>
- Catálogo da API: <http://localhost:3000/api/services>

Para ver o estado dos serviços e os logs:

```powershell
docker compose ps
docker compose logs --tail 20
```

Para parar e remover os contêineres e a rede do projeto:

```powershell
docker compose down
```

## Estrutura

```text
backend/     API Express e Dockerfile
frontend/    interface React/Vite e Dockerfile
docs/        documentação do projeto
compose.yaml orquestra os serviços no ambiente local
```

## Aviso

O Piauí no Ar é um projeto independente e educacional, sem vínculo oficial com o Governo do Piauí. Os serviços listados são apresentados como links; o projeto não representa os órgãos responsáveis nem garante a disponibilidade dos portais.