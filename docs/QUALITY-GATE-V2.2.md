# Quality Gate V2.2 — Entrega 2.1

Revisão independente do Claude Code, complementada pelo desenvolvedor em 19/12/2026. Base Git `88a2b4f09381175272de8e3984585a651fcdef57`. A fundação permanece isolada dos coletores. Escopo autorizado: H1, M1, M2, M5 e histórico do ADR-008.

## Achados e situação

As referências indicam os módulos avaliados; as linhas originais mencionadas pela revisão são mantidas quando relevantes. Os testes H1/M1/M2/M5 abrangem fixtures sintéticas. A matriz registra a avaliação técnica anterior ao aceite da revisão independente, documentado ao final.

| ID / severidade | Causa registrada | Correção e arquivo | Teste / resultado | Critério pendente e risco residual |
| --- | --- | --- | --- | --- |
| H1 · alta | Observações HTTP sem attemptId e jornadas dependiam da identidade fornecida pelo chamador, com exemplos posicionais. | SHA-256 sobre JSON canônico para HTTP sem attemptId; chave natural de jornada (serviço e executadoEm literal); identidade HTTP com attemptId preservada. [Contratos](../backend/persistencia/contratos.mjs) · [Preparação](../backend/persistencia/preparar-legado.mjs) | H1: reordenação, mudança de proveniência, retenção de fixtures e reimportação. **Aprovado**. | Conteúdos HTTP idênticos sem identificador histórico são indistinguíveis de uma duplicata. Jornada com mesma chave e conteúdo divergente requer reconciliação. |
| M1 · média | Domínios e enums podiam chegar ao SQLite sem validação de domínio; entradas inválidas não tinham classificação individual preparatória. | Validadores de enum, tipos, datas, durações, HTTP, etapas, estados e JSON; código REGISTRO_INVALIDO. Constraints existentes preservadas. [Contratos](../backend/persistencia/contratos.mjs) · [Preparação](../backend/persistencia/preparar-legado.mjs) · [Interface](../backend/persistencia/index.mjs) | M1: rejeições individuais, lote integral e regressão de FK. **Aprovado**. | Relatórios reais e quarentena persistente serão avaliados na importação autorizada. |
| M2 · média | Regra histórica de primeira ocorrência por attemptId, alias do Portal do Servidor e datas sem fuso não eram tratados pela fundação. | Preparação pura de todo o conjunto antes do fracionamento em lotes; primeira ocorrência conforme a validação mínima da V2.1; primeira incompatível registrada e ocorrências posteriores divergentes sinalizadas; alias e fuso explícito. Repositório mantém conflito transacional. [Contratos](../backend/persistencia/contratos.mjs) · [Preparação](../backend/persistencia/preparar-legado.mjs) | M2: equivalência de projeções com o leitor V2.1, conflito preservado, ausência de fuso, offset e primeira ocorrência incompatível. **Aprovado**. | Na importação, preservar a ordem histórica de cada fonte e resolver conflitos entre fontes e jornadas. Datas ausentes em registros legados continuam ausentes. |
| M3 · média | Estado atual determinado pela maior sequencia, sem validação da máquina de estados. Atualização tardia pode fazer incidente recuperado regredir ([repositório, linhas 107–113](../backend/persistencia/repositorio.mjs#L107)). | Pendente; escopo posterior. | Replay idêntico existente; transições tardias novas não validadas. **Pendente**. | Antes da integração, provar máquina de estados por canal, ordenação/reconciliação e ausência de regressão por evento tardio. |
| M4 · média | Resposta após o prazo encerra o worker inteiro, inclusive leituras ou rollback confirmado; sem reabertura automática ([interface, linhas 135–138 da revisão](../backend/persistencia/index.mjs#L135)). | Pendente; escopo posterior. | Timeout e aborto existentes; recuperação automática e distinção dos resultados tardios não validadas. **Pendente**. | Antes da integração, diferenciar resultado confirmado, falha e indeterminação, e ensaiar reabertura e descarte seguro de resposta tardia. |
| M5 · média | Testes anteriores interrompiam espera por lock, sem sincronização dentro de transação com escritas nem perda de resposta após commit. | Worker de teste instrumenta o COMMIT no worker real, com barreira Atomics; produção sem gancho. [Fixture](../backend/persistencia/fixtures/worker-falha.mjs) | M5: antes/depois do commit, lock observado, liberação, reabertura, retry e contagens 1/1/1. **Aprovado**. | Queda do host e falha física de armazenamento permanecem fora do ensaio. |
| M6 · média | Dois workers no mesmo processo não comprovam locks POSIX entre processos independentes. Teste de desempenho unitário sem asserções (linhas 192–200 e 270–303 da suíte revisada), sem medir cópia de lotes de 1.000 na thread principal. | Pendente; escopo posterior. | Regressão de dois workers e métricas unitárias repetidas. **Pendente**. | Antes da integração, validar processos independentes no volume alvo, latência/assertivas sob contenção e custo de lote de 1.000 e bytes. |
| B1 · baixa | Sequencia sem AUTOINCREMENT, com possível reutilização após excluir o maior valor ([schema, linhas 12 e 56](../backend/persistencia/schema.mjs#L12)). | Pendente. | Retenção da fonte ensaiada em H1; reutilização de sequencia no banco não validada. **Pendente**. | Definir ordenação monotônica ou cursor que permaneça correto após exclusões. |
| B2 · baixa | Coerência de servico_id e observado_ms com JSON depende do código, sem CHECK com json_extract. [Schema](../backend/persistencia/schema.mjs) | Pendente. | Validação de domínio M1 e FKs passaram; constraints de coerência JSON/colunas não acrescentadas. **Pendente**. | Definir constraints compatíveis com legado esparso e testar gravação direta inconsistente. |
| B3 · baixa | busy_timeout de 30 ms e backoff de até 59 ms podem consumir o prazo antes de 20 retries. [Worker](../backend/persistencia/worker.mjs#L17) | Pendente. | Operação unitária sob lock passou. **Pendente**. | Documentar/validar limite simultâneo de tempo e número de tentativas; número máximo não garante execução de todas. |
| B4 · baixa | Prazos usam Date.now(), suscetíveis a ajustes no relógio. [Interface](../backend/persistencia/index.mjs#L29) · [Worker](../backend/persistencia/worker.mjs#L12) | Pendente. | Testes existentes usam relógio regular. **Pendente**. | Medir prazos com relógio monotônico e simular ajuste civil antes da integração. |
| B5 · baixa | No PRAZO_INICIAL a interface não aguarda o término do worker; migração poderá terminar posteriormente, com risco de remoção dos temporários no Windows (linhas 149–152 da revisão). [Interface](../backend/persistencia/index.mjs#L152) | Pendente. | Timeout inicial existente passou; encerramento posterior não comprovado. **Pendente**. | Ensaiar inicialização interrompida, conclusão do worker e limpeza reproduzível dos arquivos. |
| B6 · baixa | ADR-008 havia perdido o registro EM AVALIAÇÃO de 08/12; ausência da data de fim de vida da linha Node.js 22. | Histórico original restaurado, marcado SUBSTITUÍDA pela decisão ACEITA posterior; data de 30/04/2027 indicada na revisão registrada como sujeita à confirmação. [ADR-008](DECISIONS.md#adr-008--armazenamento-transacional-conforme-topologia) | Comparação com HEAD. **Histórico corrigido; data não validada documentalmente nesta rodada.** | Confirmar calendário oficial e plano de suporte do runtime antes da integração. |

## Riscos complementares

- Tratar falha `messageerror` na comunicação entre threads antes da integração, incluindo resolução de solicitações pendentes.
- Medir e limitar tamanho em bytes de lotes e filas, além da quantidade de entradas. Avaliar crescimento do WAL e checkpoint sob leitura, escrita e retenção.
- A revisão apontou ausência de evidência localizada em Node.js 26 da Entrega 2. Localizado o log histórico `%TEMP%/piaui-v22-entrega2-59e30fa6/windows-sqlite.log` (12 aprovados, um skip POSIX). A rodada atual possui novo log completo.
- Resolução de 5 ms de monitorEventLoopDelay e execução pontual de lotes unitários limitam a interpretação das métricas. Os testes atuais não encerram M6.

## Evidências desta rodada

Artefatos preservados em `%TEMP%/piaui-v22-entrega21-f611d788`. Os testes Docker usaram imagens locais imutáveis, `--pull=never`, `--network none`, UID/GID 1000:1000 e tmpfs descartável. Os testes Windows utilizaram fixtures e bancos temporários. O Chromium executou com servidor local, APIs simuladas e saída externa bloqueada por proxy local e regras de resolução. As fontes operacionais continuam em arquivos.

| Ambiente | Resultado | Arquivo e SHA-256 |
| --- | --- | --- |
| API Docker, Node 22.23.5 / SQLite 3.54.1 | 34/34 (19 fundação, 15 regressões V2.1) | `api-node22.log` · `ccb2a1db32ac3a53571eb12deaf7d64665fc6c1ece97fe8467e49b40274155b7` |
| Runner Docker, Node 22.23.5 / SQLite 3.54.1 | 19/19 | `runner-node22.log` · `1549eed15a6673b03eda9b790de3061e986ba59b6cf7353c1265e376251b7fbf` |
| Windows, Node 26.14.0 / SQLite 3.54.1 | 33/34 (skip de permissão POSIX), zero falhas | `windows-node26.log` · `0ea3363f4cbe50ef7c0baef074abf9f2b16dd58719ece7a426edf3f89973dac7` |
| Playwright Chromium | 6/6 regressões de painel | `playwright-results.json` · `b8221fac0c05ed3ef6f7b448226609747ef8f56af4cd34c0ed90c8aa5ebb2e8d` |
| Operacional | IDs, imagens, status e horários de início idênticos | `operational-before.json` e `operational-after.json` · `918d5b4860812a4ed626ba4d915f4aa0f22e722ffadeb6cfb8df3a76495b555c` |

Métricas unitárias (p95 escrita / p99 event loop / máxima event loop / contenção), em ms: API Docker 1,172 / 5,931 / 6,001 / 211,199; runner Docker 0,720 / 5,587 / 5,612 / 201,999; Windows 3,043 / 18,760 / 29,049 / 238,851. O p99 Windows supera a referência provisória de 15 ms. A comparação é limitada ao ambiente sintético e a tmpfs no Docker; M6 permanece pendente.

## Aceite da revisão independente

O desenvolvedor confirmou a conclusão da revisão independente do Claude Code sobre as correções da Entrega 2.1, com veredito **APTO PARA IMPORTAÇÃO DO LEGADO EM AMBIENTE ISOLADO**. A revisão considerou H1, M1, M2, M5 e B6 **RESOLVIDOS** e conferiu, de forma independente, os seguintes resultados:

- API Docker: 34/34; runner Docker: 19/19; Windows: 33/34, com um skip POSIX.
- Playwright: seis resultados esperados e zero inesperados.
- SHA-256 dos cinco artefatos, metadados operacionais antes e depois idênticos e histórico do ADR-008 preservado. Nenhuma regressão identificada.

Continuam pendentes os oito achados M3, M4, M6 e B1–B5, com os critérios da matriz acima. Os riscos residuais permanecem registrados, incluindo a confirmação documental do calendário de suporte do Node.js 22, os riscos complementares, o hardening, o backup externo e o rollback previstos no ADR-008.

A autorização atual abrange exclusivamente o versionamento da fundação e das correções. A classificação trabalha apenas com registros já decodificados em memória. Importação do legado, integração dos coletores e corte dependem de autorização própria. A V2.2 permanece **EM ANDAMENTO**.
