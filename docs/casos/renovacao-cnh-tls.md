# Renovação de CNH: catálogo disponível, formulário bloqueado por TLS

**Status: RECUPERAÇÃO OBSERVADA.**

**Data da auditoria: 19/12/2026.**

## Relato histórico de 06/12/2026

**Status:** relato encaminhado à Ouvidoria. Recuperação ainda não verificada.

Em 6 de dezembro de 2026, o Piauí no Ar identificou uma falha na jornada pública de renovação de CNH. O catálogo oficial do Detran-PI respondeu HTTP 200 e o link de renovação estava acessível. Ao abrir o destino, o Chromium bloqueou a conexão antes de mostrar o formulário.

## Como o achado foi confirmado

1. O Playwright abriu o catálogo de Serviços de CNH e encontrou o link de renovação.
2. A navegação para `app-portal-detran-renovacao.etipi.pi.gov.br` falhou com `ERR_CERT_DATE_INVALID`.
3. A falha persistiu após sincronizar o relógio do Windows e foi reproduzida no Chrome com os avisos de segurança ativos.
4. Às 14h01min39s, no horário do Piauí, a inspeção TLS identificou o certificado `CN=etipi.pi.gov.br`, válido até `2026-10-21 23:59:59 UTC`. O Windows retornou `NotTimeValid`.

Nenhum dado pessoal foi preenchido ou enviado. O relato detalhado e a captura do aviso foram encaminhados por e-mail à Ouvidoria do Detran-PI, com cópia para a Ouvidoria da Etipi.

## O que o monitor mostrou

Uma checagem HTTP apenas do catálogo teria passado. A jornada pública identificou que a etapa de acesso ao formulário estava bloqueada. O teste não determinou quando o problema começou, sua abrangência nem o motivo operacional de o certificado expirado ter sido apresentado.

## Critério de recuperação

Reexecutar a jornada pública com validação HTTPS ativa e verificar que o formulário abre. A checagem termina antes de preencher dados, enviar documentos ou iniciar pagamento.

## Auditoria de recuperação de 19/12/2026

A auditoria consultou os registros existentes no volume de dados compartilhado pelo monitor de jornadas e pelo backend, os relatórios locais independentes, os logs do monitor e o código em operação. Os horários desta seção correspondem ao horário do Piauí (UTC−3), apresentados com precisão de segundos.

### Linha do tempo do incidente

| Data e horário | Evento |
|---|---|
| 06/12/2026, 14:01:39 | Inspeção TLS documentou certificado fora da validade após a detecção do bloqueio da jornada. |
| Relato de 06/12/2026 | Encaminhamento à Ouvidoria do Detran-PI, com cópia para a Ouvidoria da Etipi. A data e o horário do envio permanecem indeterminados no relato. |
| 08/12/2026, 10:20:57 | Execução local independente registrou falha TLS. |
| 08/12/2026, 10:43:20 | Segunda execução local independente registrou falha TLS. |
| 08/12/2026, 10:58:46 | Primeira falha no histórico operacional do monitor de jornadas. |
| 08/12/2026, 11:28:46 | Segunda falha de mesma assinatura confirmou automaticamente o incidente. |
| 08/12/2026, 11:58:47 | Terceira falha operacional. |
| 08/12/2026, 16:06:15 | Quarta falha operacional, após nova inicialização do monitor. |
| 08/12/2026, 16:36:14 | Quinta falha operacional. |
| 13/12/2026, 12:47:39 | Sexta e última falha operacional registrada. |
| 19/12/2026, 14:12:14 | Primeira recuperação registrada e transição automática para `recuperado`. |
| 19/12/2026, 14:42:10 | Segunda execução bem-sucedida, revalidando a entrada pública. |

### Histórico operacional

O arquivo `jornada-publica-detran-cnh.ndjson`, no volume `piaui-no-ar-portal_monitor-data`, continha oito execuções distintas na auditoria. O conjunto registra seis falhas seguidas de dois sucessos.

| Data | Horário | Resultado |
|---|---|---|
| 08/12/2026 | 10:58:46 | `ERR_CERT_DATE_INVALID` |
| 08/12/2026 | 11:28:46 | `ERR_CERT_DATE_INVALID` |
| 08/12/2026 | 11:58:47 | `ERR_CERT_DATE_INVALID` |
| 08/12/2026 | 16:06:15 | `ERR_CERT_DATE_INVALID` |
| 08/12/2026 | 16:36:14 | `ERR_CERT_DATE_INVALID` |
| 13/12/2026 | 12:47:39 | `ERR_CERT_DATE_INVALID` |
| 19/12/2026 | 14:12:14 | Verificada até a entrada |
| 19/12/2026 | 14:42:10 | Verificada até a entrada |

Nas seis falhas, o catálogo oficial respondeu HTTP 200, o link de renovação foi localizado e o Chromium interrompeu a navegação na terceira etapa, antes de obter resposta HTTP do destino.

As duas execuções locais independentes de 08/12/2026, às 10:20:57 e 10:43:20, constam respectivamente em `backend/data/revalidacao-piloto/jornada-publica-detran-cnh.ndjson` e `backend/data/jornada-publica-detran-cnh.ndjson` no host. Ambas registraram `ERR_CERT_DATE_INVALID` na abertura da renovação e constituem evidências adicionais fora da série operacional do volume.

### Evidências da recuperação e da revalidação

| Etapa | 14:12:14 | 14:42:10 |
|---|---:|---:|
| Abrir o catálogo oficial de CNH | HTTP 200 · 3808 ms | HTTP 200 · 1238 ms |
| Localizar o link de renovação | 11 ms | 12 ms |
| Abrir renovação e verificar a entrada | HTTP 200 · 1574 ms | HTTP 200 · 1147 ms |
| Duração total das etapas | 5393 ms | 2397 ms |
| Resultado | Verificada até a entrada | Verificada até a entrada |

As duas execuções de 19/12/2026 passaram nas três etapas. A segunda corresponde ao relatório mais recente (`jornada-publica-detran-cnh.json`) encontrado no volume e aos valores apresentados pela interface.

### Estado e encerramento automático

O [agrupador de incidentes de jornada](../../backend/jornadas.mjs) ordena e deduplica as execuções pelo horário, confirma o incidente após duas falhas consecutivas de mesma assinatura e registra a recuperação na primeira execução subsequente bem-sucedida. A [fila de incidentes abertos](../../backend/server.js) apresenta os incidentes de jornada cujo estado calculado é `aberto`.

Com os oito registros auditados, o incidente foi detectado pelo monitor em 08/12/2026 às 10:58:46, confirmado às 11:28:46, acumulou seis falhas registradas e passou de `aberto` para `recuperado` em 19/12/2026 às 14:12:14. A segunda execução bem-sucedida reforça a recuperação observada. O encerramento automático foi confirmado pela reconstrução do estado a partir dos registros e pela inspeção estática do código implantado. O histórico persistido contém as execuções que fundamentam essa transição, e o estado é calculado na leitura.

### Lacunas de monitoramento

O [agendador de jornadas](../../e2e/monitorar-jornadas.mjs) possui cadência configurada de 30 minutos entre inícios de rodadas. Foram identificados três intervalos superiores a essa cadência no histórico operacional de CNH.

| Intervalo entre observações | Tempo aproximado |
|---|---:|
| 08/12, 11:58:47 a 08/12, 16:06:15 | 4h 07min |
| 08/12, 16:36:14 a 13/12, 12:47:39 | 4 dias e 20h |
| 13/12, 12:47:39 a 19/12, 14:12:14 | 6 dias e 1h |

Os logs registraram novas inicializações do monitor em 08/12, 13/12 e 19/12, compatíveis com as interrupções de coleta. A causa exata de cada lacuna permanece indeterminada.

Entre a inspeção TLS de 06/12/2026 às 14:01:39 e a primeira recuperação observada em 19/12/2026 às 14:12:14 transcorreram 13 dias, 10 minutos e 35 segundos. Esse valor é o intervalo entre duas observações. O instante efetivo da correção, a duração real da indisponibilidade e o MTTR permanecem desconhecidos.

### Certificado e escopo das evidências

O relato de 06/12 documenta o certificado `CN=etipi.pi.gov.br`, válido até `2026-10-21 23:59:59 UTC`, e o erro `NotTimeValid`. Os relatórios de 19/12 confirmam que o Chromium, com a validação HTTPS ativa, conseguiu navegar até a entrada pública da renovação.

Os registros consultados carecem dos metadados do certificado apresentado nessas execuções, incluindo emissor, número de série, impressão digital e período de validade. A eventual substituição do certificado, a causa operacional da correção e qualquer relação causal com a manifestação encaminhada à Ouvidoria permanecem sem comprovação documental.

A [jornada pública de CNH](../../e2e/jornadas-publicas/detran-cnh.spec.mjs) verifica o catálogo, o link oficial, a resposta HTTP bem-sucedida do destino e a presença de um controle visível de entrada ou autenticação. A validação termina nessa etapa pública, antes da autenticação, do preenchimento de dados pessoais, do envio de documentos e de pagamentos. A conclusão do processo de renovação da CNH permanece fora do escopo verificado.

### Aprendizado operacional

As lacunas demonstram a necessidade de monitoramento contínuo e de acompanhamento da saúde do próprio coletor. A confiabilidade da observação depende da regularidade das rodadas, da identificação de interrupções na coleta e do frescor das evidências. A evolução do monitor deve permitir distinguir uma falha do serviço de uma ausência de observação causada pela indisponibilidade do coletor.
