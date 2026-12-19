# Registro de decisões arquiteturais

Registro aberto em 8 de dezembro de 2026 a partir do commit `2d31229a8cc86f94e9cbec971acd385236c52d00`. A data é a do registro. **ACEITA** nos ADRs retrospectivos documenta uma escolha incorporada ao repositório, com o alcance indicado. As justificativas técnicas avaliadas agora são distintas das motivações originais. Alternativas dos registros retrospectivos são comparações desta auditoria.

Status admitidos. **ACEITA**, **PROPOSTA**, **EM AVALIAÇÃO**, **REJEITADA** e **SUBSTITUÍDA**. Uma proposta ou avaliação permanece pendente de decisão do desenvolvedor e dos critérios de revisão. As referências da auditoria dão o contexto de evidência e risco.

## ADR-001 · Node.js e Express na API

- **Data e status.** 2026-12-08 · ACEITA, retrospectiva.
- **Contexto e problema.** O protótipo precisa expor catálogo e leituras, agendar checagens HTTP e servir os relatórios do navegador.
- **Decisão registrada.** Usar Node.js 22 no ambiente versionado e Express 5 na API, com módulos ESM e scripts npm. Usar Node também no runner e testes de backend.
- **Alternativas consideradas nesta auditoria.** API HTTP com biblioteca padrão, outro framework Node ou outro runtime para API e coleta.
- **Justificativa e benefícios.** A justificativa original não está documentada. O desenho atual reaproveita ferramentas de JavaScript e reduz o custo de manter linguagens e ambientes distintos no laboratório.
- **Consequências e trade-offs.** API e coleta HTTP compartilham processo e precisam de limites, visibilidade e ciclo de vida claros. Uma troca de runtime exigiria revalidar rotas e dados.
- **Evidências.** [Manifesto](../backend/package.json) · [Dockerfile](../backend/Dockerfile) · [Entrada da API](../backend/server.js#L580)
- **Revisão.** Quando o ciclo de suporte, capacidade, disponibilidade ou isolamento de recursos se tornar insuficiente.

## ADR-002 · React e Vite no dashboard

- **Data e status.** 2026-12-08 · ACEITA, retrospectiva.
- **Contexto e problema.** O painel precisa consultar periodicamente o catálogo e mostrar filtros, jornadas e diagnósticos.
- **Decisão registrada.** Usar React e Vite para aplicação cliente, com proxy de `/api` no desenvolvimento.
- **Alternativas consideradas nesta auditoria.** HTML/JS direto servido pela API, renderização server-side e SPA React com processo de build equivalente.
- **Justificativa e benefícios.** A justificativa original não está documentada. Os componentes existentes suportam a separação entre painel, detalhes e simulações, com o mesmo frontend consumindo respostas reais ou controladas.
- **Consequências e trade-offs.** A SPA depende do contrato da API. O build para produção tem de receber uma estratégia de hospedagem e de origem coerente. O Dockerfile atual serve modo de desenvolvimento.
- **Evidências.** [Manifesto](../frontend/package.json) · [Proxy](../frontend/vite.config.js) · [Dashboard](../frontend/src/App.jsx#L285)
- **Revisão.** Se surgirem requisitos de desempenho, acessibilidade, indexação ou operação que o build estático com API de leitura não atenda.

## ADR-003 · Playwright e Chromium em processo separado

- **Data e status.** 2026-12-08 · ACEITA, retrospectiva.
- **Contexto e problema.** Critérios de interface e dependências de rede extrapolam o fetch HTTP do catálogo. Executar navegador compete por recursos.
- **Decisão registrada.** Usar Playwright Test com Chromium e um worker nas jornadas públicas. Agendar por um loop em processo separado da API e publicar relatórios por arquivo.
- **Alternativas consideradas nesta auditoria.** Validar apenas HTTP, executar navegador no processo da API ou usar outra biblioteca de automação em processo próprio.
- **Justificativa e benefícios.** A justificativa original da ferramenta não está documentada. A implementação comprova suporte a seletores, iframes, navegação e evidência por etapa. O isolamento do processo limita o impacto de falhas do runner sobre a API.
- **Consequências e trade-offs.** Chromium exige binário, bibliotecas, memória e manutenção da imagem. O contrato de arquivo acopla leitor e escritor. O loop e o encerramento ainda exigem validação sob falhas.
- **Evidências.** [Configuração pública](../e2e/playwright.jornada-publica.config.js) · [Runner](../e2e/monitorar-jornadas.mjs) · [Imagem](../e2e/Dockerfile.monitor)
- **Revisão.** Quando houver atraso sustentado, pressão de recursos, problemas de compatibilidade ou critérios que o browser escolhido não consiga observar.

## ADR-004 · Docker Compose para o ambiente local

- **Data e status.** 2026-12-08 · ACEITA, retrospectiva.
- **Contexto e problema.** API, frontend e runner precisam de ambiente local reproduzível, rede e dados compartilhados.
- **Decisão registrada.** Compose base para API e frontend. Overlay adiciona o monitor Playwright. Um volume nomeado compartilha observações, e um bind de leitura fornece diagnóstico local.
- **Alternativas consideradas nesta auditoria.** Processos npm no host, container único, orquestração local em plataforma de maior complexidade.
- **Justificativa e benefícios.** A motivação original completa não está documentada. Os manifests explicitam dependências, volumes, portas e reinício e permitem separar a imagem do browser.
- **Consequências e trade-offs.** Portas e binds seguem a topologia do host. O volume comum fornece conveniência local e precisa de substituto ou validação quando os serviços forem separados em cloud.
- **Evidências.** [Compose base](../compose.yaml) · [Overlay do monitor](../compose.monitor.yaml) · [Instruções locais](../README.md#executar-localmente)
- **Revisão.** Antes de staging, ao mudar topologia ou após medir custo operacional de manter os processos no mesmo host.

## ADR-005 · Arquivos e volume como persistência da V1

- **Data e status.** 2026-12-08 · ACEITA, retrospectiva.
- **Contexto e problema.** Reinícios do processo não devem apagar a última leitura, as evidências de jornada ou o estado de envio.
- **Decisão registrada.** Persistir snapshots JSON, histórico NDJSON de jornada e estado em arquivos locais, usando volume no Compose. HTTP mantém uma janela móvel com preservação de registros necessários.
- **Alternativas consideradas nesta auditoria.** Memória, SQLite em volume local e PostgreSQL acessível pela rede.
- **Justificativa e benefícios.** A justificativa original não está documentada. Arquivos dão leitura direta e integração de baixo custo para um escritor por conjunto.
- **Consequências e trade-offs.** Atualizações de snapshot usam rename, com consistência limitada ao arquivo. Sem transação entre append e snapshot, coordenação de réplicas ou restore comprovado. Retenção do NDJSON segue pendente.
- **Evidências.** [HTTP V1](AUDIT-V1.md#persistência-e-integridade) · [Relatórios](../e2e/jornadas-publicas/relatorios.mjs#L6) · [Ouvidoria](../backend/ouvidoria.mjs#L44)
- **Revisão.** Na V2.2, medir escrita, volume e recuperação. Reavaliar diante de múltiplos escritores, corrupção, crescimento ou publicação em serviços separados.

## ADR-006 · Coleta sintética pública em dois canais

- **Data e status.** 2026-12-08 · ACEITA, retrospectiva.
- **Contexto e problema.** Uma página responder pode coexistir com falha em uma etapa posterior da jornada pública.
- **Decisão registrada.** Observar resposta/tempo do ponto de entrada em HTTP e critérios de etapas públicas com Playwright. Agrupar incidentes por canal. Documentar limites da evidência e exigir aprovação humana para comunicação operacional.
- **Alternativas consideradas nesta auditoria.** Somente HTTP, somente automação de navegador ou telemetria interna dos órgãos, que exigiria outra relação de acesso.
- **Justificativa e benefícios.** O caso TLS documenta o valor da diferença entre catálogo e entrada de um serviço. O README registra a opção por critérios públicos. A justificativa histórica da frequência atual não está documentada. Canais distintos permitem preservar o ponto observado.
- **Consequências e trade-offs.** Sondagens externas sofrem efeitos de DNS, TLS, rede e bloqueios próprios do monitor. Critérios de interface podem mudar. O projeto precisa limitar frequência, preservar evidência e registrar quais etapas foram verificadas.
- **Evidências.** [README](../README.md#validação-em-portais-oficiais) · [Caso CNH](casos/renovacao-cnh-tls.md) · [Regras](../AGENTS.md#monitoramento-e-comunicação-externa)
- **Revisão.** Quando mudarem escopo, políticas dos alvos, critérios ou frequência. Abrir decisão específica antes de expandir o nível de acesso.

## ADR-007 · Railway como candidato de hospedagem

- **Data e status.** 2026-12-08 · EM AVALIAÇÃO.
- **Contexto e problema.** O piloto precisa operar continuamente com navegador isolado, frontend produtivo, rede controlada e dados duráveis.
- **Decisão em avaliação.** Comparar Railway com hospedar um Compose em VM gerenciada pelo operador ou outro PaaS. Avaliar o cenário B como alvo por etapas. Considerar cenário A para ensaio privado quando volume e egress forem comprováveis.
- **Alternativas consideradas.** Permanecer local durante a V2, VM com Compose, Railway e PaaS equivalente.
- **Justificativa e benefícios esperados.** A API tem porta de runtime e Chromium tem imagem separada. Um PaaS pode reduzir a operação de hosts. O custo, o contrato de volume e as condições de rede do provedor ainda exigem validação autorizada.
- **Consequências e trade-offs.** Um storage comum por volume pode não se traduzir entre serviços. O provedor introduz limites, recursos cobrados e características de rede que influenciam a sondagem.
- **Evidências.** [API](../backend/server.js#L580) · [Monitor](../e2e/Dockerfile.monitor) · [Cenários](AUDIT-V1.md#preparação-para-produção-e-railway)
- **Revisão.** Após comprovar isolamento, staging, reinício, persistência, política de egress, impacto de origem do monitor e orçamento aceitável.

## ADR-008 · Armazenamento transacional conforme topologia

### Avaliação inicial · 2026-12-08

Registro histórico **SUBSTITUÍDA** pela decisão posterior de 19/12/2026. O status original da avaliação permanece transcrito abaixo.

- **Data e status.** 2026-12-08 · EM AVALIAÇÃO.
- **Contexto e problema.** A V2 precisa gravar tentativas e reconstruir estado, inclusive após interrupção. Leitores e escritores podem operar em serviços separados.
- **Decisão em avaliação.** Começar a V2.1 no armazenamento local atual, por proposta de implementação. Comparar arquivos com contrato formal e SQLite para host único. Considerar PostgreSQL privado no cenário B quando acesso por rede ou concorrência real justificar.
- **Alternativas consideradas.** Arquivos com fonte canônica, SQLite com volume, PostgreSQL local ou gerenciado.
- **Justificativa e benefícios esperados.** O problema imediato é o evento ausente, independente do motor. SQLite agrega transações sem um serviço extra. PostgreSQL permite transações, índices e acesso comum por rede entre serviços independentes.
- **Consequências e trade-offs.** SQLite exige validar filesystem, acesso e backup. PostgreSQL acrescenta migrations, conexões, custos e manutenção do restore. A escolha de reter ou descartar dados depende da política futura.
- **Evidências.** [Escritor Playwright](../e2e/jornadas-publicas/relatorios.mjs#L6) · [Persistência da V1](AUDIT-V1.md#persistência-e-integridade) · [Etapas V2](ROADMAP.md#v2--engenharia-de-confiabilidade)
- **Revisão.** Após ensaio de interrupção e restore e medição de volume, frequência de escrita e requisitos de topologia. A adoção de um banco exige decisão e autorização próprias.

### Decisão · 2026-12-19

- **Data e status.** 2026-12-19 · ACEITA para a V2.2 em host único, com implementação em desenvolvimento e prontidão operacional pendente.
- **Contexto e problema.** A V2.1 conserva tentativas HTTP em arquivos. Jornadas ainda publicam histórico e snapshot separadamente. Recuperação, identidade e retenção precisam de uma fonte transacional comum aos dois canais.
- **Decisão.** Usar SQLite via `node:sqlite`, schema versionado e tabelas STRICT, WAL, `synchronous=FULL` e `foreign_keys=ON`. Cada processo terá uma conexão em Worker Thread dedicado, com interface assíncrona, fila, retries e prazos limitados. Transações curtas agrupam observações e transições, sem I/O externo durante a transação. A API e o runner deverão operar sem root (UID/GID 1000:1000), com inicialização reproduzível do diretório SQLite dedicado, separado do legado. Fixar as imagens por digest e manter os avisos de estabilidade do módulo. Preservar JSON/NDJSON e realizar backups em armazenamento independente do volume principal.
- **Alternativas avaliadas.** Arquivos com journal, bloqueios e compactação próprios exigiriam recriar garantias transacionais. PostgreSQL oferece acesso por rede e concorrência de escritores, com um serviço e manutenção adicionais. SQLite atende ao perfil local medido sem dependências externas ao Node.
- **Evidências.** As PoCs Windows e Docker (Entregas 1 e 1.1) usaram SQLite 3.54.1, posterior à correção WAL-reset, com Node.js 26.14.0 e 22.23.5 respectivamente. Preservaram 43.200 observações, 1.440 identidades concorrentes, integridade e idempotência. O Docker sem root validou permissões 2770/0660, 16 retries recuperados e restore com WAL/SHM em quarentena. A retenção no processo principal apresentou atraso máximo do event loop de 163,71 ms, contra 5,79 ms com worker dedicado. Backup concorrente em outro volume validou 43.500 observações com a origem em 43.750. Sob escrita intensa, a cópia só terminou após cessar a escrita. Os ensaios são sintéticos e locais.
- **Consequências e riscos residuais.** WAL requer filesystem local compatível e um único host. Escritores são serializados, e backups concorrentes podem sofrer reinícios. O runtime de referência temporária é Node.js 22.23.5, linha LTS, com `node:sqlite` experimental nessa versão. Revisar o calendário de suporte e correções da linha 22 antes da operação contínua e testar Node.js 24 LTS, incluindo Playwright e a estabilidade efetiva do módulo, antes de trocar o runtime. Durabilidade sob perda do host, backup externo, rollback integral para V2.1 e retenção operacional permanecem sem validação. O runner histórico `fecbe82fc513` ficou indisponível para recriação na PoC.
- **Escopo da Entrega 2.** Fundação em [backend/persistencia](../backend/persistencia/index.mjs), com caminho explícito, schema inicial, proveniência opcional, transições fornecidas pelo chamador e testes sintéticos. A ordem de publicação das transições é registrada separadamente do horário observado. Importação, reconciliação de eventos tardios, preparação dos volumes, integração, backup externo e corte exigem entregas e autorização próprias. O ADR-005 continua descrevendo a persistência efetivamente usada pelos coletores atuais.
- **Revisão.** Reavaliar PostgreSQL se os serviços precisarem compartilhar estado entre hosts, o filesystem deixar de atender ao WAL, a contenção superar limites mesmo com transações curtas, ou a política de recuperação não for alcançável. Reavaliar também diante de fim do suporte do runtime ou falhas de integridade observadas.

### Complemento da Entrega 2.1

- **Quality Gate independente.** Correções autorizadas H1, M1, M2 e M5 documentadas com resultados e pendências em [QUALITY-GATE-V2.2.md](QUALITY-GATE-V2.2.md). Identidade HTTP sem attemptId usa hash do conteúdo canônico, e jornada usa serviço e executadoEm literal. A preparação do legado distingue duplicatas, conflitos e registros incompatíveis, preserva a primeira tentativa histórica e o alias Portal do Servidor. A política de retenção e os demais critérios de integração continuam pendentes.
- **B6 · Suporte.** A revisão independente indica 30/04/2027 como fim de vida da linha Node.js 22. A data requer confirmação documental no calendário oficial antes da integração. A referência temporária validada segue Node.js 22.23.5; a linha 24 LTS continua candidata a avaliação.

## ADR-009 · Redis, BullMQ e workers adicionais

- **Data e status.** 2026-12-08 · EM AVALIAÇÃO.
- **Contexto e problema.** O navegador já roda como processo separado. Distribuir tarefas ou adicionar um broker pode ser útil se atraso, escala ou entrega durável exigirem.
- **Decisão em avaliação.** Manter a coleta inicialmente em um agendador por canal, com execução Playwright separada. Avaliar Redis/BullMQ e workers adicionais apenas sob necessidade mensurada.
- **Alternativas consideradas.** Loop atual com controle de estado, agendamento persistente no banco escolhido ou fila dedicada.
- **Justificativa e benefícios esperados.** Evitar custo de coordenação antes de conhecer cadência e backlog. Uma fila pode controlar concorrência e reentrega quando houver trabalhos distribuídos.
- **Consequências e trade-offs.** Um broker acrescenta operação, falhas de entrega e necessidade de idempotência. Redis/BullMQ não elimina duplicatas de efeito por si só. Workers adicionais pressionam CPU, RAM e limites dos alvos.
- **Evidências.** [Cadência do runner](../e2e/monitorar-jornadas.mjs#L32) · [Rodada HTTP](../backend/server.js#L225) · [Cenário C](AUDIT-V1.md#preparação-para-produção-e-railway)
- **Revisão.** Se observações mostrarem rodadas perdidas, fila necessária entre componentes ou atraso sustentado em relação à cadência e a solução simples se tornar insuficiente.

## ADR-010 · Observabilidade interna incremental

- **Data e status.** 2026-12-08 · PROPOSTA.
- **Contexto e problema.** O dashboard mostra sinais dos alvos. Uma interrupção dos coletores, API lenta ou saturação do host exige sinais próprios.
- **Decisão proposta.** Começar por logs estruturados, IDs de rodada/tentativa, heartbeat, métricas de atraso, frescor, latência, erros e saturação. Definir SLIs internos e só então SLOs. Avaliar Prometheus/Grafana para agregação, dashboards e alertas. Avaliar OpenTelemetry quando rastrear chamadas entre componentes trouxer benefício.
- **Alternativas consideradas.** Console/liveness, instrumentação mínima com coleta nativa do provedor e stack dedicada desde o início.
- **Justificativa e benefícios esperados.** Medir o mínimo necessário reduz o tempo de diagnóstico e orienta capacidade e custo. IDs permitem correlação inicial com pouca infraestrutura.
- **Consequências e trade-offs.** Instrumentar tem custo. É preciso controlar cardinalidade, retenção e acesso a logs. Traces e métricas na infraestrutura dedicada aumentam armazenamento e operação.
- **Evidências.** [Health](../backend/server.js#L93) · [Logs do runner](../e2e/monitorar-jornadas.mjs#L30) · [Indicadores válidos](AUDIT-V1.md#observabilidade-e-sre)
- **Revisão.** Após uma linha de base com cobertura e frescor demonstrados ou quando alertas e correlação atravessarem serviços suficientes para justificar ferramentas dedicadas.

## ADR-011 · Identidade e durabilidade da tentativa HTTP

- **Data e status.** 2026-12-08 · ACEITA.
- **Contexto e problema.** Na V1, tentativas sem resposta eram informadas transitoriamente e deixavam lacunas após reinício. Uma taxa baseada apenas em respostas recebidas tem viés de seleção.
- **Decisão.** O JSON existente guarda as tentativas de cada rodada. `schemaVersion: 2`, `roundId` (UUID) e `attemptId` (`roundId:id`) identificam a versão, a rodada e a tentativa. `id` identifica o serviço, `checkedAt` registra a conclusão e `responseTimeMs` a duração observada. `outcome` é `http_response` ou `no_response`. A resposta mantém `httpStatus` e o resultado `status` da V1. Sem resposta, `errorCategory` registra `dns`, `tls`, `timeout`, `transport` ou `unknown`. `erroChecagem` contém somente um código permitido ou `null`. Registros legados mantêm os metadados disponíveis e a regra de identificação do Portal do Servidor antigo.
- **Alternativas consideradas.** Continuar com último erro em memória, guardar apenas contadores ou tornar cada tentativa uma observação durável.
- **Projeções e retenção.** O catálogo usa a última resposta para o frescor e mantém a leitura legada como fallback quando ela não indica falha de coleta. `ultimaTentativa` e `falhaAtualizacao` refletem a coleta persistida, inclusive falhas V1 cujo código de erro indica uma tentativa sem HTTP. O histórico exibe respostas e falhas de coleta em 24 h. Fora da janela, o arquivo conserva a última resposta, a última tentativa e as evidências exigidas para incidentes abertos. Falhas de coleta identificáveis na V1 ou na V2 ficam fora do agrupamento de incidentes de página.
- **Snapshots inconsistentes.** Em um array misto, os índices inválidos são registrados em log e as leituras válidas continuam disponíveis. Antes de regravar, o monitor preserva byte a byte o snapshot original em um arquivo no mesmo diretório, identificado pelo SHA-256 do conteúdo. Arquivos ilegíveis e arrays sem nenhum registro interpretável bloqueiam novas gravações até a correção do arquivo e o reinício do processo.
- **Consequências e trade-offs.** Cada rodada publica um lote por fila, arquivo temporário e rename. Só depois a API passa a servir o novo estado. Se a escrita falhar, o acionamento manual recebe HTTP 500, os acionamentos automáticos registram a falha e o lote fica em memória até a próxima escrita. Uma interrupção antes do rename pode perder o lote, e uma falha prolongada pode acumular lotes em memória. A deduplicação usa as identidades ainda retidas. A escrita reprocessa o arquivo todo e pressupõe um único escritor. Resistência à perda de energia, recuperação de volume e detecção de rodadas ausentes continuam sem validação.
- **Evidências.** A suíte do backend passou em 15 de 15 testes no Node.js 22.23.5 em Docker sem rede e em 15 de 15 no Node.js 26.14.0. O Playwright passou em 6 de 6 regressões do painel no Chromium, com APIs simuladas e runner em Node.js 26.14.0. A cobertura inclui snapshot misto, bloqueio de sobrescrita e falha TLS V1 seguida de recuperação. [Implementação](../backend/checagens-http.mjs) · [Testes do backend](../backend/monitor-inicial.test.mjs) · [Regressão do painel](../e2e/tests/monitor-recuperacao.spec.js) · [R03](AUDIT-V1.md#riscos-e-questões-técnicas)
- **Aceite e revisão.** O desenvolvedor aceitou o ADR após a aprovação dos oito critérios do Quality Gate. O roadmap encaminha os limites de integridade, retenção e armazenamento para a V2.2 e os limites de detecção e acompanhamento da coleta para a V2.3. [Roadmap](ROADMAP.md#v21--registrar-todas-as-tentativas-http)
