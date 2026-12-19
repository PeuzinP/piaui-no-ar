# Roadmap técnico do Piauí no Ar

O planejamento parte da [auditoria da V1](AUDIT-V1.md) de 8 de dezembro de 2026. As prioridades seguem os riscos R01–R11 da auditoria. Complexidade é relativa ao projeto e considera alteração de comportamento, testes, operação e custo recorrente.

**Status possíveis** — CONCLUÍDO, EM ANDAMENTO, PLANEJADO, EM AVALIAÇÃO e BLOQUEADO. A conclusão exige evidência de aceite. Uma decisão em avaliação depende dos critérios publicados em [DECISIONS.md](DECISIONS.md).

**Ordem proposta** — Consolidar V2 local, antecipar cloud e observabilidade básica na V3, avançar a inteligência operacional na V4 e preservar V5/V6 para automação e análise assistida. O piloto exige saúde, retenção, segurança e restauração antes de gerar o conjunto de observações que alimentará correlações. Egress, fronteira pública e cadeia de build podem ser desenhados durante a V2, mas são bloqueadores de exposição.

## V1 · Protótipo funcional local

- **Status e prioridade.** CONCLUÍDO no marco de linha de base estática, como inventário de capacidades presentes no repo. Prioridade de referência. Complexidade média.
- **Objetivo e problema.** Demonstrar a diferença entre disponibilidade HTTP e uma etapa pública utilizável pelo cidadão.
- **Entregáveis.** Catálogo, monitor HTTP, dez jornadas públicas, relatórios, incidentes e recuperação por observação, painel, diagnóstico, testes e demonstrações locais.
- **Dependências.** Node.js, Express, React/Vite, Playwright/Chromium e configuração local com arquivos ou Compose.
- **Aceitação do marco.** Implementações e pontos de entrada localizados no SHA auditado, mais validações históricas datadas nos documentos. Operação atual, CI verde para o SHA e prontidão produtiva ficam pendentes de verificação. [Auditoria](AUDIT-V1.md#inventário-e-funcionalidades) · [Jornadas documentadas](jornadas-publicas.md#cobertura-e-resultado-real)
- **Conceitos.** Sondagem HTTP, monitoramento sintético, evidência por etapa e detecção externa de recuperação.

## V2 · Engenharia de confiabilidade

### V2.1 · Registrar todas as tentativas HTTP

**Primeira intervenção técnica após a auditoria.**

- **Status, prioridade e complexidade.** CONCLUÍDO · P1 (R03) · média.
- **Objetivo e problema.** Conservar a evidência da rodada quando DNS, TLS ou timeout impedem resposta. Na V1 auditada, a tentativa sem resposta se perdia ao reiniciar.
- **Entregáveis implementados.** Contrato versionado de tentativa, gravação no JSON existente e projeções de última resposta, última tentativa e histórico. Os registros V1 mantêm os metadados de origem. [ADR-011](DECISIONS.md#adr-011--identidade-e-durabilidade-da-tentativa-http)
- **Dependências.** Linha de base V1, armazenamento local e testes com entradas controladas. O contrato de tentativa pode ser mantido em uma futura mudança de armazenamento.
- **Critérios tecnicamente validados.** Fixtures locais cobrem V1, HTTP 200 e 503, DNS, TLS, timeout, transporte e erro desconhecido. Confirmam idempotência, reinício após falha sem resposta, preservação do horário HTTP, resposta posterior com histórico preservado e falha de escrita com o snapshot anterior legível. O agrupamento, a confirmação e a recuperação HTTP continuam baseados nas evidências aplicáveis. [Testes](../backend/monitor-inicial.test.mjs)
- **Aceite técnico.** O desenvolvedor aprovou o encerramento com os oito critérios do Quality Gate atendidos. O backend passou em 15 de 15 testes no Node.js 22.23.5 em Docker sem rede e em 15 de 15 no Node.js 26.14.0. O Playwright passou em 6 de 6 regressões do painel no Chromium, com APIs simuladas e runner em Node.js 26.14.0.
- **Riscos encaminhados.** A V2.2 concentra retenção de evidências de inconsistência, alcance da deduplicação, dependência de escritor único, perda de lotes antes da publicação e validação de recuperação do volume e durabilidade sob perda de energia. A V2.3 concentra a detecção de rodadas ausentes e o acompanhamento de falhas de escrita e lotes pendentes.
- **Conceitos.** Contrato e evolução de schema, observação versus inferência, identidade e idempotência, atomicidade local, testes de falha/restart e viés de amostragem.

### V2.2 · Integridade, retenção e estados de incidente

- **Status, prioridade e complexidade.** EM ANDAMENTO · P1 (R04), P2 (R06) · média.
- **Objetivo e problema.** Manter uma leitura recuperável após escrita parcial e limitar crescimento sem perder contexto de falhas ativas.
- **Entregáveis.** Fonte canônica de cada observação, projeção do último resultado, validação de relatório, política de retenção, backup/restore de dados e regras explícitas para confirmação, bloqueio, recuperação e substituição por canal. SQLite escolhido para a topologia local após PoCs de concorrência, recuperação e hardening (ADR-008).
- **Dependências.** V2.1 para compatibilidade e ADR-008 para a decisão de armazenamento. Importação e corte dos dados legados exigem autorização própria.
- **Aceitação.** Interromper gravações em fixtures preserva a leitura válida ou sinaliza degradação por item. Restore reproduz histórico esperado e chaves de incidentes. Há limites mensuráveis de retenção e teste de ocorrências longas, duplicação, oscilação e recuperação por nova observação.
- **Entregas incrementais.** 1 e 1.1: PoCs locais de SQLite e hardening aceitas com condições para implementação. 2: fundação isolada de schema e worker assíncrono, exercitada com fixtures sintéticas. Próximas: importação idempotente e reconciliação do legado em ambiente isolado, preparação de imagens e volumes sem root, integração por canal, retenção e ensaios de backup externo e rollback. A V2.2 só será concluída após o Quality Gate operacional e aceite humano.
- **Quality Gate da Entrega 2.1.** H1/M1/M2/M5 e o histórico B6 foram tratados nesta rodada. O [registro da revisão](QUALITY-GATE-V2.2.md) detalha evidências e critérios pendentes antes da integração, em especial M3 (ordem/estado de incidentes), M4 (respostas tardias) e M6 (concorrência entre processos e custo de lotes). B1–B5, confirmação do suporte do runtime e riscos complementares permanecem sujeitos a tratamento e aceite explícito. Importação isolada e integração continuam condicionadas a nova revisão e autorização.
- **Conceitos.** Transação, integridade, concorrência, índices, retenção, máquina de estados, RPO e RTO.

### V2.3 · Saúde dos coletores e confiança na CI

- **Status, prioridade e complexidade.** PLANEJADO · P1 (R05), P2 (R08) · média.
- **Objetivo e problema.** Distinguir parada de coleta, falta de resposta, erro do runner e falha observada no serviço. A API já tem liveness, e a coleta pode parar sem que o processo da API deixe de responder.
- **Entregáveis.** Heartbeat por agendador, horários planejado/iniciado/finalizado, logs estruturados com ID de rodada e tentativa, indicadores de duração, atraso, erros e uso de recursos. Parada controlada. Testes de reinício com Chromium isolado e suites com egress bloqueado, status de build, lint e testes por SHA.
- **Dependências.** Identidade de V2.1. Coordenação com a retenção de V2.2. Configuração de fixtures independentes para as duas coletas.
- **Aceitação.** Uma falha do Chromium em staging local degrada somente o canal de jornada. A parada termina subprocessos, e o reinício retoma em instância única. O painel ou operação identifica atraso, última rodada válida e estado parcial. CI controlada registra os resultados do SHA e não consulta alvos públicos.
- **Conceitos.** Liveness, readiness, vitalidade do coletor, isolamento, sinais, observabilidade de processos e qualidade de CI.

### V2.4 · Fronteira pública e saída autorizada

- **Status, prioridade e complexidade.** PLANEJADO · P1 (R01, R02), P2 (R09, R11) · média.
- **Objetivo e problema.** Delimitar o conteúdo público, as ações operacionais e as conexões do monitor antes de qualquer exposição contínua.
- **Entregáveis.** Origem pública única, DTOs de leitura revisados, API operacional restrita, revisão de CORS e proxy, limites de leitura e coleta, política de destino e redirecionamento, proteção de TLS, contexto de build mínimo, retenção de evidências e falha de Ouvidoria isolada por item.
- **Dependências.** Inventário de rotas/origens e autorização de monitoramento real quando aplicável. Pode avançar em paralelo às definições de persistência sem exigir alteração de banco.
- **Aceitação.** Ingresso público serve apenas rotas e evidências aprovadas. Ações operacionais ficam inacessíveis desse ingresso. Testes com destinos simulados confirmam a política de saída, efeitos de bloqueio, volume de requisições e ausência de dados sensíveis no artefato público. Envio permanece condicionado à revisão e à aprovação humana.
- **Conceitos.** Fronteiras de confiança, egress, privilégio mínimo, rate limiting, sanitização e segurança da cadeia de build.

## V3 · Piloto cloud e observabilidade operacional

- **Status, prioridade e complexidade.** EM AVALIAÇÃO · P2 (R07), condicionada à resolução dos P1 de publicação · média.
- **Objetivo e problema.** Provar operação contínua em ambiente controlado com custo previsível, isolamento e caminho de reversão. O piloto segue o cenário B em etapas. O cenário A pode servir a um ensaio privado quando o contrato de volume for suficiente.
- **Entregáveis.** Seleção de provedor, imagem web produtiva, serviços internos, storage persistente, staging/produção isolados, build imutável e promoção por SHA/digest, health checks, recursos limitados, backup/restore e rollback ensaiados. Painel interno ou sumário estruturado de disponibilidade da API, frescor, lacunas, latência, erros e saturação. Definição de SLIs e de SLO interno depois da linha de base.
- **Dependências.** V2 aceita, responsabilidade operacional definida, critério de orçamento, dados de capacidade, aprovação explícita do deploy e de qualquer coleta real. Railway e desenho de armazenamento seguem ADR-007 e ADR-008.
- **Aceitação.** Staging com fixtures valida rede, TLS, permissões, continuação da coleta quando um componente reinicia e recuperação de volume/dados. O operador demonstra promoção e reversão. Relatório de CPU, memória, disco, volume de requisições e mecanismos de custo sustenta a escolha. Se a coleta em nuvem for autorizada, a origem e classes de bloqueio ficam identificadas.
- **Conceitos.** Ingresso, rede privada, artefato imutável, CI/CD, FinOps, SLI/SLO, error budget e burn rate quando houver dados válidos.

## V4 · Inteligência operacional

- **Status, prioridade e complexidade.** PLANEJADO · P2 · média a alta.
- **Objetivo e problema.** Relacionar sinais HTTP e de jornada sem amplificar falsos positivos ou atribuir causas internas por coincidência.
- **Entregáveis.** Correlação temporal por serviço, origem e etapa, deduplicação por regra explícita, classificação de ocorrências e mapa de dependências observáveis. Histórico das hipóteses com campos de confiança e evidência.
- **Dependências.** Eventos estáveis, observações com origem e critérios versionados, retenção suficiente e métricas de qualidade do piloto.
- **Aceitação.** Casos controlados comprovam agrupamento de falhas correlatas e preservação de ocorrências independentes. Lacunas, bloqueios e mudanças de critério permanecem visíveis. O histórico distingue hipótese de evidência.
- **Conceitos.** Correlação temporal, cardinalidade, causalidade, deduplicação e rastreabilidade.

## V5 · Automação operacional

- **Status, prioridade e complexidade.** PLANEJADO · P3 · média.
- **Objetivo e problema.** Reduzir o esforço repetitivo do operador e normalizar resposta, escalonamento e comunicação de incidentes.
- **Entregáveis.** Runbooks de falha, backup e rollback, notificações internas, relatórios periódicos, revisão e trilha de aprovações, fluxo de reconciliação para entrega incerta.
- **Dependências.** Sinais úteis e qualidade de incidentes de V2–V4. Rascunhos e transporte ficam no escopo de R09.
- **Aceitação.** Simulações cobrem bloqueio, confirmação, recuperação e entrega incerta. O operador consegue refazer a trilha de cada estado. Toda comunicação externa tem evidência revisada e aprovação explícita.
- **Conceitos.** Resposta a incidentes, operação por runbook, deduplicação de alerta, idempotência de envio e auditoria.

## V6 · Análise assistida de incidentes

- **Status, prioridade e complexidade.** EM AVALIAÇÃO · P3 · alta.
- **Objetivo e problema.** Ajudar o operador a revisar incidentes complexos quando volume e qualidade de evidências justificarem o esforço.
- **Entregáveis.** Experimentos de sumarização, correlação assistida e geração de hipóteses auditáveis, com referências às observações e revisão humana.
- **Dependências.** Histórico íntegro, dados sanitizados, taxonomia testada, procedimento de revisão e orçamento. Valor comparado a regras determinísticas antes de adoção.
- **Aceitação.** Amostra rotulada por revisão humana mede correção e utilidade. Hipóteses sem evidência são sinalizadas, e efeitos externos dependem de aprovação explícita. A operação segue disponível caso a ferramenta assistida falhe.
- **Conceitos.** Avaliação, proveniência, privacidade, limites de confiança e controle humano.

## Condições para adicionar infraestrutura

- **PostgreSQL.** Reavaliar quando serviços em hosts distintos precisarem compartilhar estado transacional, a concorrência de escritores superar os limites medidos ou SQLite não atender integridade e restore (ADR-008).
- **Redis, BullMQ e novos workers.** Avaliar com atraso sustentado em relação à cadência, necessidade de distribuição ou de fila durável, incluindo o plano de idempotência e falha do broker.
- **Prometheus, Grafana e OpenTelemetry.** Começar pelo conjunto mínimo de logs, medições e correlação da V2.3. Avaliar séries/alertas dedicados com carga e operação comprovadas. Avaliar traces quando os tempos entre componentes separados exigirem esse detalhamento.
- **Orçamento.** Comparar alternativas pela medição do piloto local e por estimativas verificadas na etapa de provedor, contemplando armazenamento, Chromium, banco, logs e tráfego. O projeto ainda não tem custo financeiro projetado nesta linha de base.
