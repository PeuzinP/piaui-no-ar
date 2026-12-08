# Piauí no Ar

Observatório técnico independente dos serviços digitais públicos do Piauí. O painel mostra quais páginas responderam, em que etapa uma jornada falhou e quando o monitor observou a recuperação.

## O que o painel acompanha

- **10 serviços** — Gov.pi, Piauí Saúde Digital, CNH, Licenciamento e CRLV, IPVA, Portal do Servidor, Gov.pi Empresas, Portal da Transparência, Diário Oficial e Fala.BR.
- **Disponibilidade** — checagens de página a cada 15 minutos, com código HTTP, latência, horário e erros de conexão. Depois de 30 minutos, a checagem aparece como desatualizada.
- **Incidentes** — a fila põe falhas recentes e confirmadas primeiro. Os detalhes mostram as etapas que passaram, o ponto da falha, o horário e a situação do rascunho para a ouvidoria.
- **Jornadas públicas** — o Playwright executa as dez verificações a cada 30 minutos. O catálogo mostra o resultado da página ao lado do resultado da jornada. Cada jornada registra horário, duração, última etapa concluída, primeira etapa com problema e evidência técnica. Relatórios com 90 minutos ou mais aparecem como desatualizados.
- **Jornadas simuladas** — os 10 serviços têm cenários locais, visíveis com `?demo=jornada`. O cenário Gov.pi demonstra uma recuperação após duas respostas HTTP 504.
- **Diagnóstico** — o painel exibe os testes locais e o resultado do GitHub Actions. Quando a consulta ao GitHub falha, o último resultado conhecido pode ser exibido com um aviso.

A interface usa navegação lateral no desktop, layout responsivo, pesquisa por nome ou descrição e filtro por categoria. Nos cartões, **Jornada pública** e **Checagens recentes** abrem modais independentes. Cada relatório mantém seu próprio horário. Use **Ver evidências** para consultar os dados técnicos de uma etapa.

## Validação em portais oficiais

Em 08/12/2026, as dez jornadas rodaram contra os portais oficiais. Sete passaram. A entrada da renovação de CNH retornou `ERR_CERT_DATE_INVALID`. Licenciamento ficou inconclusivo após o link oficial recusar a conexão sem resposta HTTP. A tela da Busca LAI abriu após a transição para o Informa.BR, mas a chamada que carrega o filtro de órgãos respondeu HTTP 403 ao monitor. Consulte a [matriz de resultados, critérios e fontes](docs/jornadas-publicas.md) e o [registro do caso original de CNH](docs/casos/renovacao-cnh-tls.md).

As verificações terminam na parte pública, antes de autenticação, inserção de dados pessoais, envio de solicitações, emissão de boletos ou pagamento. No Gov.pi Cidadão, o monitor permite somente a consulta de leitura que carrega a categoria pública Transporte e Veículos. No IPVA, a jornada abre por GET o destino público da opção Pagamento e verifica os controles da consulta.

## Executar localmente

Com o Docker Desktop em execução, rode na raiz do projeto.

```powershell
docker compose -f compose.yaml -f compose.monitor.yaml up -d --build
docker compose -f compose.yaml -f compose.monitor.yaml ps
docker compose -f compose.yaml -f compose.monitor.yaml logs --tail 30 monitor-jornadas
```

Abra [o painel local](http://localhost:5173). A configuração base publica a API em `localhost:3000`. O volume `monitor-data` guarda o histórico, os relatórios de jornadas e o último resultado conhecido do GitHub Actions. A persistência dos relatórios foi confirmada após recriar o contêiner do backend.

No Compose, o backend inicia uma rodada se alguma página estiver sem checagem ou se a última leitura tiver 30 minutos ou mais. Depois, segue o intervalo de 15 minutos. Tentativas sem resposta HTTP preservam a última leitura e seu horário. O cartão informa a falha de atualização, enquanto o horário da jornada continua vindo do relatório do Playwright. Para conferir pela API, compare `checkedAt` em `/api/services` com `executadoEm` em `/api/jornadas-publicas/:id`.

Para parar a pilha mantendo o volume:

```powershell
docker compose -f compose.yaml -f compose.monitor.yaml down
```

### Executar sem Docker

Com as dependências instaladas, abra dois terminais na raiz.

```powershell
npm.cmd --prefix backend start
```

```powershell
$env:API_PROXY_TARGET = 'http://127.0.0.1:3000'
npm.cmd --prefix frontend run dev -- --host 127.0.0.1 --port 5173
```

O painel abre em [127.0.0.1:5173](http://127.0.0.1:5173). Nesse modo, a API e o Playwright usam `backend/data/`. Para escolher outro diretório, defina `PIAUI_DATA_DIR` com o mesmo caminho absoluto nos dois processos. Para desativar a consulta de diagnóstico ao GitHub nesse ambiente, use `GITHUB_ACTIONS_OFFLINE=1` no backend.

### Demonstrar o rascunho de ouvidoria

Abra [a demonstração de ouvidoria](http://127.0.0.1:5173/?demo=ouvidoria), selecione **Ver detalhes** em **Renovação de CNH** e use **Copiar rascunho**. A demonstração usa duas observações fictícias de falha TLS, identificadas como simulação.

Na fila de monitoramento, o rascunho aparece após duas observações distintas e consecutivas da mesma falha comprovável, com uma chave por incidente. O texto pode ser copiado para e-mail ou Fala.BR. Para o DETRAN-PI, o destinatário é `ouvidoria@detran.pi.gov.br`, conforme o [guia oficial do Estado](https://www.semarh.pi.gov.br/ouvidoria-guia-de-acesso.pdf#page=6). Os demais rascunhos apontam para `atendimento@ouvidoriageral.pi.gov.br`, canal oficial de triagem da [Ouvidoria-Geral do Estado](https://www.pi.gov.br/orgao/ouvidoria-geral-do-estado-do-piaui/).

O envio operacional vem desativado e exige um transporte local compatível com `sendmail`, configurado pelo operador, com credenciais mantidas fora do projeto. Revise o texto no painel, copie o identificador do incidente real confirmado e use `node backend/encaminhar-ouvidoria.mjs <identificador> --aprovar <identificador>` com `OUVIDORIA_ENVIO=1` e `OUVIDORIA_SENDMAIL` apontando para o executável por caminho absoluto. O processo registra a entrega ao transporte local ou o estado a verificar. A entrega ao transporte não equivale a um protocolo da Ouvidoria.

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
npm.cmd --prefix backend test
```

A suíte padrão usa dados controlados para as jornadas, incluindo Licenciamento na página e em iframe, a busca do Informa.BR com HTTP 403 e as classificações de falha. Ela também cobre busca, filtros, histórico, diagnóstico e o fluxo de rascunho. Os testes do backend exercitam o envio com um transporte simulado.

Para reproduzir as verificações da navegação, dos modais e da partida do monitor com histórico controlado, rode na raiz.

```powershell
node --test backend/monitor-inicial.test.mjs
Push-Location e2e
try {
    npx.cmd playwright test detalhes-servico.spec.js
} finally {
    Pop-Location
}
docker compose -f compose.yaml -f compose.monitor.yaml config --quiet
```

Com uma pilha Compose que já tenha um volume com leituras antigas, execute `docker compose -f compose.yaml -f compose.monitor.yaml up -d --build`. Consulte `http://localhost:3000/api/services` e abra um cartão para conferir os dois horários. Com a pilha rodando, `docker compose -f compose.yaml -f compose.monitor.yaml restart backend` repete o teste de inicialização preservando o volume.

Para rodar as dez jornadas nos portais oficiais, execute o comando abaixo em `e2e/` após instalar o Chromium. Um resultado com falha, bloqueio ou leitura inconclusiva mantém o relatório local e produz código de saída diferente de zero. A API serve a última execução em `GET /api/jornadas-publicas/:id`.

```powershell
npx.cmd playwright test --config=playwright.jornada-publica.config.js
```

Para rodar continuamente as dez jornadas sem Docker, use `npm.cmd run jornadas:monitorar` em `e2e/`.

## Estrutura

| Caminho | Conteúdo |
| --- | --- |
| `frontend/` | Interface React e Vite. |
| `backend/` | API Node.js/Express, checagens periódicas e agrupamento de incidentes. |
| `e2e/` | Testes Playwright, jornadas públicas, simulações e monitor de jornadas. |
| `docs/` | Arquitetura local e registro técnico do caso de CNH. |
| `compose.yaml` e `compose.monitor.yaml` | Orquestração local do frontend, backend e monitor de jornadas. |

## Situação do projeto

O painel usa azul-petróleo e verde-lima. A logo e o favicon trazem o mapa do Piauí com um pulso e estão em `frontend/public/marcas/`.

O Piauí no Ar é um projeto educacional independente, sem vínculo oficial com o Governo do Piauí ou com a ETIPI.

### Prévia do link

O cartão Open Graph de 1200 × 630 px está em `frontend/public/marcas/piaui-no-ar-og.png`. Para publicar, use a URL HTTPS do painel, com a barra final, no build do Vite. Por exemplo:

```powershell
npm.cmd --prefix frontend run build -- --base=https://painel.exemplo.com/
```

Substitua o domínio de exemplo pelo endereço público do projeto. Nesse exemplo, `og:url` aponta para `https://painel.exemplo.com/` e `og:image` para `https://painel.exemplo.com/marcas/piaui-no-ar-og.png`. Se o painel ficar em um subdiretório, inclua-o na URL passada ao build. Os caminhos relativos permitem conferir o cartão em localhost.
