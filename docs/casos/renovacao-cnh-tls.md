# Renovação de CNH: catálogo disponível, formulário bloqueado por TLS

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
