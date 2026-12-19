# Contexto técnico do Piauí no Ar

O Piauí no Ar é um observatório independente, sem vínculo com órgãos públicos, voltado à confiabilidade de serviços digitais públicos do Estado do Piauí. Surgiu para investigar até onde o cidadão consegue avançar na parte pública de um serviço depois que a página inicial responde.

O projeto combina monitoramento HTTP, automação de navegador e evidência por etapa. A meta de longo prazo é produzir inteligência operacional externa sobre jornadas digitais. O desenvolvimento funciona como laboratório de GovTech, DevOps, SRE e engenharia de confiabilidade. Cada evolução deve ligar um problema observado a uma decisão, a um trade-off e a um critério de validação.

Linha de base em 8 de dezembro de 2026, no commit `2d31229a8cc86f94e9cbec971acd385236c52d00`. A [auditoria da V1](AUDIT-V1.md) distingue comportamento demonstrado no código, resultados históricos documentados e hipóteses.

## Escopo e estado

| Estado | Capacidade | Limite atual |
| --- | --- | --- |
| **Implementado** | Catálogo de dez serviços, checagem HTTP, latência da sondagem, última leitura, histórico de 24 h e sinalização de desatualização. | A observação HTTP descreve o ponto de entrada sondado. O frescor do catálogo usa o horário da última resposta conhecida, com compatibilidade para leituras V1. |
| **Implementado** | Dez verificações Playwright em Chromium com critérios públicos de interface, conteúdo ou resposta de dependência. O monitor em processo separado executa rodadas e publica evidência textual por etapa. | O escopo termina antes de login, preenchimento de dados pessoais, envio ou transação. O critério de Despesas verifica uma consulta histórica específica. |
| **Implementado** | Agrupamento e recuperação observada por canal, dashboard com catálogo, modais, fila de incidentes, diagnóstico local e leitura de GitHub Actions com fallback. | Recuperação é uma nova observação positiva no escopo da verificação. A API de fila expõe incidentes abertos. Playwright não tem endpoint de histórico de transições como o HTTP. |
| **Implementado** | Demonstrações locais e rascunho de Ouvidoria. A CLI oferece transporte local sob aprovação, desabilitado por padrão. | A demo de jornada depende de relatório gerado localmente. A entrega ao transporte é registrada separadamente de eventual resposta da Ouvidoria. |
| **Parcialmente implementado** | Persistência com volume, deduplicação e controle de concorrência dentro de cada processo, testes Node/Playwright e workflows de CI. | Seguem pendentes a integridade entre arquivos de jornada, validação de restore e saúde do coletor. |
| **Não verificado** | Aprovação dos testes no commit auditado, operação contínua, capacidade real, desempenho, custo, cobertura percentual e condições atuais dos serviços externos. | A auditoria foi estática. O README e a matriz de jornadas registram verificações históricas com data e escopo próprios. |
| **Concluído** | A V2.1 registra tentativas HTTP com e sem resposta e reconstrói o catálogo e o histórico após reiniciar. | Os oito critérios do Quality Gate foram aprovados e o desenvolvedor formalizou o aceite. [ADR-011](DECISIONS.md#adr-011--identidade-e-durabilidade-da-tentativa-http) |
| **Em andamento** | V2.2 com SQLite aceito para host único. Fundação isolada em desenvolvimento, com worker dedicado, schema versionado e testes sintéticos. | Coletores continuam em JSON/NDJSON. Importação, integração, retenção, backup externo e rollback operacional pendentes. |
| **Em avaliação** | Railway como opção de hospedagem, PostgreSQL para topologia distribuída e ferramentas de filas, workers e observabilidade conforme necessidade medida. | Adoção depende de validação, manutenção, isolamento e orçamento. |

As tecnologias efetivas são Node.js 22, npm, Express, React, Vite, JavaScript ESM, Playwright/Chromium, Docker, Docker Compose e GitHub Actions. Oxlint está disponível como script da interface. Os locks fixam dependências para instalação. O navegador consulta a API por proxy Vite local, com suporte parcial a uma origem customizada. A API agrega a leitura e o agendador HTTP. O runner de jornadas executa o Playwright em subprocesso e compartilha dados com a API por arquivos. Os dois agendadores têm cadências independentes. O [README](../README.md) descreve o uso local e a [arquitetura local](arquitetura-local.md) registra uma etapa anterior.

## Caso de renovação de CNH

Em 6 de dezembro de 2026, o projeto documentou HTTP 200 no catálogo do Detran-PI e bloqueio TLS no destino de renovação antes de exibir a entrada. O Chromium registrou `ERR_CERT_DATE_INVALID`. O caso registra verificações complementares de validade do certificado e encaminhamento humano à Ouvidoria. A auditoria preserva esse relato histórico, inclusive o critério de revalidar a entrada com TLS ativo. O ocorrido não estabelece o início, a abrangência, a causa operacional interna ou a situação atual do serviço. [Caso CNH](casos/renovacao-cnh-tls.md) · [Resultados documentados das jornadas](jornadas-publicas.md#cobertura-e-resultado-real)

## Restrições para evoluir

- Preservar autonomia do projeto, orçamento sustentável e capacidade de manutenção por um operador. Medir consumo de Chromium, armazenamento e carga por origem antes de dimensionar a infraestrutura.
- Acessar apenas interfaces públicas autorizadas ou legitimamente acessíveis, com cadência e concorrência controladas. Registrar bloqueio sem contornar proteção, manter TLS ativo e usar apenas operações de leitura sem dados pessoais reais.
- Separar reação do monitor, alcance observado e hipóteses de causa. Uma amostra descreve a execução e a origem do monitor. Metas internas de SRE pertencem ao Piauí no Ar.
- Manter evidência pública mínima, estado operacional restrito e revisão humana antes de comunicações externas. Tratar token e transporte como configuração privada.

## Próximo objetivo técnico

A V2.1 conserva a última resposta HTTP e a última tentativa. DNS, TLS, timeout e outras falhas de coleta ficam visíveis no histórico sem alterar o frescor da resposta ou a confirmação de incidentes HTTP. A validação final registrou 15 de 15 testes de backend em Node.js 22.23.5 e 15 de 15 em Node.js 26.14.0, além de 6 de 6 regressões de painel no Playwright com Chromium e APIs simuladas.

A V2.2 está em andamento para integridade, retenção e estados de incidente. As PoCs confirmaram viabilidade do SQLite no host local, com Node.js 22.23.5 e SQLite 3.54.1 nas imagens ensaiadas. A Entrega 2 implementa a fundação isolada de persistência, sem conectar os coletores. A decisão e os limites constam do ADR-008. A V2.3 está planejada para vitalidade dos coletores e confiança na CI. Os riscos residuais da V2.1 estão encaminhados no roadmap.

O [roadmap](ROADMAP.md) detalha sequência, dependências e aceitação. O [registro de decisões](DECISIONS.md) documenta as escolhas existentes e opções em avaliação. A [auditoria](AUDIT-V1.md) preserva a linha de base, o diagrama atual e os riscos. O [AGENTS.md](../AGENTS.md) concentra as regras para futuras tarefas.
