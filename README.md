# Piauí no Ar

Observatório técnico independente dos serviços digitais públicos do Piauí. O painel mostra quais páginas responderam, em que etapa uma jornada falhou e quando o monitor observou a recuperação.

## O que o painel acompanha

- **10 serviços** — Gov.pi, Piauí Saúde Digital, CNH, Licenciamento e CRLV, IPVA, Portal do Servidor, Gov.pi Empresas, Portal da Transparência, Diário Oficial e Fala.BR.
- **Disponibilidade** — checagens de página a cada 15 minutos, com código HTTP, latência, horário e erros de conexão. Depois de 30 minutos, a checagem aparece como desatualizada.
- **Incidentes** — agrupamento de falhas consecutivas, histórico e registro da recuperação observada.
- **Jornadas públicas** — o Playwright verifica a entrada da renovação de CNH e o início da entrega de um PDF do Diário Oficial a cada 30 minutos. Relatórios com 90 minutos ou mais aparecem como desatualizados.
- **Jornadas simuladas** — os 10 serviços têm cenários locais, visíveis com `?demo=jornada`. O cenário Gov.pi demonstra uma recuperação após duas respostas HTTP 504.
- **Diagnóstico** — o painel exibe os testes locais e o resultado do GitHub Actions. Quando a consulta ao GitHub falha, o último resultado conhecido pode ser exibido com um aviso.

A interface usa navegação lateral no desktop, layout responsivo, pesquisa por nome ou descrição, filtro por categoria e acesso ao histórico de cada serviço.

## Evidências do piloto

| Serviço | Resultado observado |
| --- | --- |
| Renovação de CNH | O catálogo respondeu HTTP 200 e apresentou o link. A abertura do formulário falhou com `ERR_CERT_DATE_INVALID`. A evidência foi encaminhada à ouvidoria. [Registro do caso](docs/casos/renovacao-cnh-tls.md) |
| Diário Oficial | A consulta pública de listagem respondeu HTTP 200. O início da entrega do PDF retornou HTTP 206. |
| Portal do Servidor | O monitor registrou `CERT_HAS_EXPIRED` antes de receber uma resposta HTTP e agrupou as falhas consecutivas. |

As jornadas públicas usam páginas abertas, sem conta pessoal, envio de formulários ou pagamentos. Cada resultado descreve a etapa observada na última execução.

## Executar localmente

Com o Docker Desktop em execução, rode na raiz do projeto.

```powershell
docker compose -f compose.yaml -f compose.monitor.yaml up -d --build
docker compose -f compose.yaml -f compose.monitor.yaml ps
docker compose -f compose.yaml -f compose.monitor.yaml logs --tail 30 monitor-jornadas
```

Abra [o painel local](http://localhost:5173). A configuração base publica a API em `localhost:3000`. O volume `monitor-data` guarda o histórico, os relatórios de jornadas e o último resultado conhecido do GitHub Actions. A persistência dos relatórios foi confirmada após recriar o contêiner do backend.

Para parar a pilha mantendo o volume:

```powershell
docker compose -f compose.yaml -f compose.monitor.yaml down
```

## Testes e desenvolvimento

Use uma versão do Node.js compatível com o projeto, como Node 22.23.5. Deixe as portas 3100 e 5178 livres para a suíte local.

```powershell
npm.cmd ci --prefix backend
npm.cmd ci --prefix frontend
npm.cmd ci --prefix e2e

Push-Location e2e
try {
    npx.cmd playwright install chromium
    npm.cmd test
} finally {
    Pop-Location
}

npm.cmd --prefix frontend run build
```

Na validação do painel anterior às últimas mudanças de marca, os 15 testes Playwright passaram. A suíte cobre API, catálogo no celular, busca e filtros, diagnóstico, recuperação de incidentes e falha na jornada de CNH com a página inicial disponível. O [workflow Monitor ARM64](.github/workflows/monitor-arm64.yml) validou a inicialização do Chromium em ARM64 nativo.

## Estrutura

| Caminho | Conteúdo |
| --- | --- |
| `frontend/` | Interface React e Vite. |
| `backend/` | API Node.js/Express, checagens periódicas e agrupamento de incidentes. |
| `e2e/` | Testes Playwright, jornadas públicas, simulações e monitor de jornadas. |
| `docs/` | Arquitetura local e registro técnico do caso de CNH. |
| `compose.yaml` e `compose.monitor.yaml` | Orquestração local do frontend, backend e monitor de jornadas. |

## Situação do projeto

O projeto segue em desenvolvimento local. A identidade visual está em avaliação, com uma proposta inspirada na Pedra Furada da Serra da Capivara.

O Piauí no Ar é um projeto educacional independente, sem vínculo oficial com o Governo do Piauí ou com a ETIPI.
