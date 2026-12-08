# Jornadas públicas

## Transparência · Despesas

Em 8 de dezembro de 2026, a página inicial do [Portal da Transparência](https://transparencia.pi.gov.br/) mostrou o cartão Despesas em **Mais Acessados**. O cartão abriu [Despesas](https://transparencia.pi.gov.br/despesas). A [orientação da CGE](https://portal.pi.gov.br/cge/receitas-e-despesas/) confirma a consulta pública por exercício, período e órgão. A interface atual refaz a consulta quando os filtros mudam.

1. Abrir o portal e seguir o cartão Despesas.
2. Selecionar exercício **2024**, referência inicial e final **Dezembro**, e órgão **Secretaria da Educação**.
3. Confirmar o filtro `orgao_id=14`, a resposta HTTP 200 da consulta e a coluna **Empenhado** na tabela. As linhas exibidas devem pertencer ao órgão 14, com pelo menos uma data de emissão em dezembro de 2024.

O resultado real passou em 8 de dezembro de 2026. O relatório registra horário, duração, última etapa concluída, primeira etapa com falha e as evidências disponíveis. Uma resposta 5xx indica falha do serviço. Restrições de acesso como HTTP 401, 403, 429 ou tela de verificação indicam bloqueio ao monitor. Uma página que responde com controles ausentes pode indicar mudança na interface. Problemas de rede sem resposta e resultados sem correspondência verificável ficam inconclusivos. A verificação confirma a jornada para um filtro histórico, sem avaliar a completude dos dados estaduais.

## Cobertura e resultado real

Última verificação em 8 de dezembro de 2026, no horário do Piauí. A última etapa concluída e a primeira etapa com problema são campos separados no relatório.

| Jornada | Caminho e critério | Última etapa concluída | Resultado observado |
| --- | --- | --- | --- |
| Renovação de CNH | [Serviços de CNH](https://portal.pi.gov.br/detran/servicos-de-cnh/) → Renovação. A tela precisa exibir a entrada da renovação. | Localizar o link de renovação. | **Falha observada.** O formulário não abriu. O navegador registrou `ERR_CERT_DATE_INVALID` antes de uma resposta HTTP. |
| Diário Oficial | [Diário Oficial](https://www.diario.pi.gov.br/doe/) → edição pública. Conferir a resposta e a assinatura `%PDF-`. | Verificar o início da entrega do PDF. | **Passou.** HTTP 206 e assinatura PDF confirmados. |
| Transparência | [Portal da Transparência](https://transparencia.pi.gov.br/) → Despesas → dezembro de 2024 e órgão 14. | Verificar resultado da consulta filtrada. | **Passou.** HTTP 200 e linhas do órgão com data do período na tabela. |
| Detran · Licenciamento | [Serviços de Veículo](https://portal.pi.gov.br/detran/servicos-de-veiculo/) → Emissão de Licenciamento. Conferir Placa, RENAVAM e Consultar na página ou num iframe do Getran. | Localizar Emissão de Licenciamento. | **Inconclusiva.** O destino `www.pi.getran.com.br` recusou a conexão com `ERR_CONNECTION_REFUSED`, sem resposta HTTP. |
| SEFAZ · IPVA | [SEFAZ – IPVA](https://www.piauidigital.pi.gov.br/portal/servico/sefaz-ipva) → Pagamento. Abrir o [DAR-IPVA](https://webas.sefaz.pi.gov.br/dar-ipva/) por GET e conferir Consultar IPVA, Placa, Renavam e Consultar. | Verificar a entrada Consultar IPVA. | **Passou.** Campos e botão renderizados. |
| Gov.pi Cidadão | [Catálogo](https://pidigital.pi.gov.br/app/catalog) → Transporte e Veículos → [Consultar Meus Veículos](https://pidigital.pi.gov.br/app/catalog/transporte-e-veiculos/consultar-meus-veiculos). Conferir nome do serviço e Acessar Serviço Digital. | Abrir ficha e verificar Acessar Serviço Digital. | **Passou.** Ficha e opção de acesso visíveis. |
| Gov.pi Empresas | [Gov.pi Empresas](https://www.piauidigital.pi.gov.br/) → Serviços integrados → [Abertura de Empresa](https://www.piauidigital.pi.gov.br/portal/servico/abertura-de-empresa). Conferir Abertura de Matriz e Abertura de Startup. | Verificar a entrada de Abertura de Empresa. | **Passou.** As duas opções apareceram. |
| Piauí Saúde Digital | [Aplicativo web](https://app.piauisaudedigital.com.br/) → `/auth/login`. Conferir os dois controles de entrada. | Verificar os controles de login do Piauí Saúde Digital. | **Passou.** Entradas Gov.br e Piauí Saúde Digital renderizadas. |
| Portal do Servidor | [Governo do Piauí](https://www.pi.gov.br/) → Contracheque Online → [perfil do servidor](https://pidigital.pi.gov.br/app/app-perfil-servidor). Conferir CPF e Senha na página de entrada Gov.pi. | Verificar a entrada oficial do Contracheque Online. | **Passou.** O perfil levou à tela Gov.pi com CPF e Senha. |
| Acesso à informação | [Fala.BR](https://falabr.cgu.gov.br/v2/) → Pedido de Acesso à Informação → [aviso de transição](https://falabr.cgu.gov.br/web/cidadao/novo-informa-br) → [Busca LAI no Informa.BR](https://informabr.cgu.gov.br/busca). Conferir a tela de busca e a resposta do filtro público de órgãos. | Abrir a tela pública Busca LAI. | **Bloqueio ao monitor.** Título, campo de pesquisa e botão Buscar renderizaram. `/publico/busca/pedidos/orgaos` respondeu HTTP 403. |

### Licenciamento

O [catálogo do Detran](https://portal.pi.gov.br/detran/servicos-de-veiculo/) e o [iframe da página Emissão de Licenciamento](https://portal.pi.gov.br/detran/emissao-de-licenciamento/) apontavam para o mesmo endereço em `www.pi.getran.com.br`. Na inspeção complementar, o [formulário em getran.detran.pi.gov.br](https://getran.detran.pi.gov.br/site/apps/veiculo/filtroplacarenavam-consultaveiculo.jsp), também referenciado pelo [site do Detran-PI](https://portal.pi.gov.br/detran/), exibiu Placa e RENAVAM. A jornada mantém como alvo o link publicado no catálogo e registra a falha desse percurso. Se o catálogo atualizar o endereço para o host oficial atual, o mesmo monitor aceita e verifica os campos.

### Portal do Servidor

O catálogo usa `https://pidigital.pi.gov.br/app/app-perfil-servidor`. O redirecionamento observado foi para `https://login.pi.gov.br/auth/realms/pi/protocol/openid-connect/auth`. O monitor guarda os endereços sem parâmetros ou fragmentos de sessão. O endpoint legado `https://portaldoservidor.pi.gov.br/` saiu do catálogo monitorado. As observações antigas preservadas no armazenamento local ficam identificadas como `portal-servidor-legado`.

### Método e retomada

O monitor aceita navegação de leitura. Na categoria do Gov.pi Cidadão, o aplicativo usa um POST de leitura para carregar itens públicos. A regra permite esse pedido apenas para a categoria e paginação observadas, com os valores fixos do catálogo, sem digitar ou enviar o formulário de busca. No IPVA, o monitor abre o destino público por GET, sem acionar o POST do botão Pagamento.

Os testes de CI usam páginas e respostas controladas. Para revalidar os pontos de atenção em um Chromium com acesso aos portais, rode `novas-jornadas.spec.mjs` com `playwright.jornada-publica.config.js`. Em Licenciamento, confirme se o link publicado volta a abrir e renderiza o formulário. No Informa.BR, confirme se o filtro de órgãos volta a responder. Na CNH, reexecute com a validação HTTPS ativa.
