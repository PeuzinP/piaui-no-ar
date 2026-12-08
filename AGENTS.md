# Instruções para agentes no Piauí no Ar

## Identidade do projeto

O Piauí no Ar é um observatório técnico independente e educacional de
serviços digitais públicos do Piauí, sem vínculo institucional com órgãos
públicos. O projeto pratica GovTech, DevOps, SRE e engenharia de confiabilidade.

O monitor investiga a experiência do cidadão pela perspectiva externa.
Uma resposta HTTP bem-sucedida confirma apenas a resposta observada.
Uma jornada confirma até a última etapa pública que seus critérios cobrem.

Use o projeto como laboratório de aprendizado profissional. Explique as
decisões relevantes, a evidência, os trade-offs e como validar o resultado.

## Regras de engenharia

- Preserve comportamentos existentes, compatibilidade de dados e contratos
  consumidos pelo painel. Mude-os apenas quando o escopo o exigir.
- Mantenha a separação de responsabilidades entre interface, leitura,
  agendamento, execução, armazenamento e comunicação operacional.
- Priorize soluções simples, sustentáveis, confiáveis e fáceis de operar.
- Reutilize as ferramentas existentes e evite novas dependências por padrão.
- Solicite autorização explícita para mudanças arquiteturais relevantes.
- Justifique alternativas e trade-offs em decisões arquiteturais.
- Proteja credenciais, logs e artefatos por padrão. Exclua segredos do Git,
  contexto de build, logs, relatórios e variáveis públicas do frontend.
- Preserve a última observação confirmada e represente separadamente
  falhas da coleta, lacunas e dados desatualizados.
- Prefira mudanças verificáveis com fixtures locais e fontes versionadas.
- Registre o estado de uma decisão com o vocabulário de `docs/DECISIONS.md`.

## Monitoramento e comunicação externa

- Monitore exclusivamente interfaces públicas autorizadas ou legitimamente
  acessíveis, com escopo e critérios por jornada.
- Pare antes de autenticação e de operações que alterem dados. Não contorne
  CAPTCHA, controles de acesso, TLS ou mecanismos de proteção.
- Não use dados pessoais reais em testes ou jornadas sintéticas.
- Verifique destinos, redirecionamentos e subrecursos conforme a política
  de saída. Trate qualquer POST de leitura como exceção de escopo explícito.
- Controle frequência e concorrência por ambiente e destino. Respeite os
  limites de utilização. Trate bloqueios como sinais para revisão.
- Expresse o que foi observado, quando, de onde e em qual etapa. Separe
  bloqueio, mudança de interface, inconclusão, falha e recuperação.
- Uma única observação descreve aquela tentativa. Afirmações de impacto
  generalizado e de causa interna exigem evidência adicional.
- Mantenha evidências públicas sanitizadas e restrinja material operacional.
- Submeta rascunhos e comunicações externas à revisão humana. Exija
  aprovação explícita antes de qualquer envio ou publicação externa.

## Regras operacionais

- Não realize commit, push ou deploy sem autorização explícita.
- Não execute migrations nem instale novas dependências sem autorização
  explícita.
- Não dispare monitoramentos reais nem jornadas externas sem autorização
  explícita. Prefira testes offline e com transporte simulado.
- Não descarte alterações locais. Confira o estado do Git antes de editar
  e mantenha as mudanças preexistentes, inclusive alterações do operador.
- Não altere arquivos fora do escopo autorizado.
- Em auditoria somente leitura, limite-se à inspeção estática e a comandos
  de leitura. Trate builds, suítes e execução de serviços como ações que
  podem gravar artefatos ou agendar atividade externa.

## Fluxo de desenvolvimento

1. Compreenda o objetivo, o comportamento atual e suas restrições.
2. Inspecione a área relevante e confirme o estado dos arquivos.
3. Apresente a solução proposta, proporcional à tarefa.
4. Justifique decisões arquiteturais relevantes e os critérios de escolha.
5. Implemente somente o escopo autorizado.
6. Execute verificações seguras e pertinentes. Use fixtures e diretórios
   isolados quando a verificação escrever dados.
7. Apresente resultados, limitações e decisões tomadas. Diferencie testes
   existentes, testes executados e conclusões não verificadas.
8. Atualize a documentação afetada quando autorizado.

## Gestão de contexto

Leia apenas os documentos necessários à tarefa.

- [Contexto do projeto](docs/CONTEXT.md) para escopo e estado resumido.
- [Roadmap](docs/ROADMAP.md) para sequência e critérios de aceitação.
- [Decisões](docs/DECISIONS.md) para escolhas e candidatos da arquitetura.
- [Auditoria V1](docs/AUDIT-V1.md) para a linha de base com evidências.
- [README](README.md) para operação e testes conforme o fluxo local.
- [Arquitetura local](docs/arquitetura-local.md) para contexto histórico.
- [Jornadas públicas](docs/jornadas-publicas.md) para critérios por jornada.
- [Caso de CNH](docs/casos/renovacao-cnh-tls.md) para o relato histórico.

## Economia de contexto e de execução

- Comece pelos arquivos versionados que influenciam a tarefa. Evite reler
  conteúdo já conferido e ignore artefatos gerados quando dispensáveis.
- Use referências de arquivo e linha em vez de grandes blocos de código.
- Evite duplicar relatórios e ajuste a extensão à complexidade da tarefa.
- Não use subagentes paralelos sem autorização.
- Faça pesquisas externas apenas quando forem necessárias e autorizadas.

Antes de entregar, confira o escopo do diff, a consistência das referências
e a distinção entre fatos implementados, relatos históricos e planos.
