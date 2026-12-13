# Estado do projeto

Atualizado em: 2026-12-13

## Fase atual

**Etapa 3.6.0 — consolidação arquitetural, simplificação operacional e preparação para homologação comercial (candidata à homologação comercial real).** Desenvolvida exclusivamente sobre a base oficial do GitHub (`5510dc8`), a versão 3.6.0 unifica o cadastro comercial em um catálogo canônico (`catalogo_condicoes` + `catalogo_condicoes_versoes`), detecta e exige resolução explícita de conflitos entre fontes legadas (`catalogo_conflitos`), unifica todas as ferramentas comerciais da IA, corrige os erros técnicos da 3.5.1 (`marca::text`, equivalência semântica de canais oficiais, busca marca+modelo e links de até 10.000 caracteres preservados integralmente), reforça os validadores determinísticos (telefones `0800`/`0300`/`300x`/`400x`/fixo/celular, garantias não cadastradas e confirmações falsas), reformula a homologação (cliente simulado fiel, auditor contextual, falhas críticas separadas, diagnóstico de inconclusivos, versionamento e reprocessamento somente da auditoria, reexecução direcionada e interrupção por erro sistêmico), adiciona a **Central de Prontidão Comercial** (100% determinística) e o **Modo de Treinamento Comercial** pelo painel, simplifica a navegação administrativa e aprimora o Laboratório estilo WhatsApp. A suíte está em **214/214**, `typecheck` e `build` passam e a interface foi validada no navegador contra mock HTTP fiel à Responses API (41/41 chamadas sem violações de contrato, 0 erros de console). **Nada foi publicado, enviado por WhatsApp ou pago de verdade.** A qualidade comercial com IA real permanece **pendente** na instalação do proprietário por ausência de chave OpenAI autorizada neste ambiente. O V3 segue em rascunho, o 0800 segue inativo e a Etapa 4 continua proibida. Relatório completo em `docs/ENTREGA-ETAPA-3.6.0.md` e guia em `docs/13-guia-3.6.0.md`.

## Entregue na Etapa 3.7

**Escala do auditor.** O prompt enviava a rubrica completa, incluindo `peso` (1,0–1,2), sem declarar a escala; o schema não tinha limites e o parser aceitava valores até 10. O auditor devolveu pesos como notas (0,97; 1,08; 1,2), e a aprovação que exige 8/10 reprovou os 30 cenários mesmo com 27 recomendações de aprovação. A rubrica agora chega sem pesos, a escala 0–10 é explícita no prompt e no schema (`minimum`/`maximum`), o laudo declara `escala` e nota fora do limite invalida o laudo inteiro para retentativa. Laudo 0–1 com recomendação de aprovação é normalizado para 0–10 e registrado em `escalaAplicada`; o mínimo 8 e a exigência de ausência de falha crítica permanecem.

**Bloqueio de respostas.** A validação tratava a palavra "desconto" em "não consigo confirmar desconto" como oferta e substituía a resposta inteira pelo fallback fixo, que se repetia. O bloqueio comercial agora só dispara com valor (`R$`/`%`) ou menção afirmativa a desconto, cupom, promoção ou condição especial; a orientação de correção e as restrições V3 lembram que informações gerais, respostas diretas e perguntas de qualificação continuam permitidas quando a oferta não está liberada.

**Fontes determinísticas.** O verificador só reconhecia telefones e valores retornados por ferramenta na própria conversa; o 0800 ativo/validado e as condições vigentes do catálogo não entravam. `verificarCenario` passou a receber `FontesAutorizadas` (canais ativos/validados e condições vigentes, com parcelas calculadas), a mesma base do atendimento. Valores inventados continuam reprovados; o teste cobre 0800 com e sem fonte e parcela derivada de condição autorizada.

**Cliente simulado.** O prompt agora declara o perfil do cenário e proíbe arredondar ou inventar faturamento/volume; uma guarda determinística detecta número de faturamento divergente dos fatos (inclusive "15 mil" contra R$ 25.000), tenta uma correção e, se necessário, usa a fala correta. O limite `classificacao.limite_stone` está em R$ 10.000 no seed, enquanto os cenários Ton usam R$ 25.000–94.000; por isso os nove cenários Ton de preço/taxa/fechamento ainda são classificados Stone. O ajuste é administrativo: elevar o limite acima do maior faturamento Ton no painel **Configurações → Classificação comercial**; nenhum valor comercial foi inventado ou alterado no código.

**Testes.** `tests/homologacao-3.7.test.ts` cobre escala, normalização, limites, aprovação, fontes de telefone/valor/parcela, fala do cliente e recusa de desconto (9/9). Regressões direcionadas `v35`, `homologacao-determinismo`, `v3-regressao-341`, `validacao-links-342` e `v36-regressao` passam; `typecheck` e `build` passam. Nenhuma homologação com API real foi executada e o V3 continua em rascunho.

## Entregue na Etapa 3.6.0

**Correção pontual (2026-12-13) — crash da homologação.** A coluna `homologacao_resultados.determinismo` nasceu na 0010 com default `'{}'::jsonb`; resultados pendentes ou encerrados por erro de infraestrutura ficavam com objeto e a tela quebrava em `(determinismo ?? []).map is not a function`. A migration `0013_homologacao_determinismo_array.sql` troca o default para `'[]'::jsonb` e converte apenas placeholders vazios, sem excluir resultados. A API normaliza `determinismo`, `conversa` e `ferramentas` na leitura, e a tela usa `normalizarLista` antes de qualquer `.map`. Teste direcionado em `tests/homologacao-determinismo.test.ts` (3/3) cobre helper, banco e retorno V2/V3.

**Catálogo comercial canônico (Single Source of Truth).** A migration aditiva `supabase/migrations/0012_v3_6_catalogo_canonico_treinamento.sql` (com reversão segura em `db/rollback_0012.sql`) cria `catalogo_condicoes`, `catalogo_condicoes_versoes` e `catalogo_conflitos`, estende `produtos` com `diferenciais`, `garantia` e `disponivel_pronta_entrega`, desacopla `cupons` da exigência de `oferta_id` e vincula `pedidos_diretos` a snapshots versionados. As tabelas históricas (`ofertas`, `ofertas_versoes`, `condicoes_fluxo`, `vendas_ton`) e todas as fotos em `produto_midias` permanecem intactas. Divergências entre ofertas legadas e condições V3 nunca são sobrescritas silenciosamente: abrem conflito `pendente` (bloqueando edição direta com HTTP 409 até resolução explícita no painel).

**Ferramentas unificadas e bugs técnicos corrigidos.** `consultar_produtos`, `consultar_preco_publico`, `consultar_ofertas_e_taxas`, `obter_link_ton` e `recalcularAutorizacoes` consomem exclusivamente o repositório canônico `packages/db/src/repos/catalogo.ts`. Corrigido `operator does not exist: marca = text` em `consultar_base_conhecimento` (`marca::text`), adicionada equivalência semântica e validação de canais em `consultar_canais_oficiais`, e aprimorada a resolução marca + modelo e resposta explícita para modelo inexistente em `apps/api/src/produto-util.ts` e `apps/api/src/ia/servico.ts`. Links de até 10.000 caracteres com query/fragmento/cupons permanecem integralmente preservados.

**Segurança, validadores e classificação comercial.** `packages/core/src/ia/validacao.ts` e `packages/core/src/homologacao/verificacoes.ts` bloqueiam deterministicamente telefones sem fonte autorizada (`0800`, `0300`, `300x`, `400x`, fixo e celular fora de URLs autorizadas), menções a garantias não cadastradas (ex.: garantia vitalícia sem cadastro oficial) e confirmações falsas de ações comerciais. `packages/core/src/comercial/intencao.ts` e `v3.ts` separam dúvidas pré-venda de suporte técnico e interesse de posse atual, preservando o limite Ton/Stone e o território oficial da franquia (`Crato`, `Barbalha`, `Jardim`, `Missão Velha`, `Porteiras` — CE).

**Homologação reformulada.** O cliente simulado segue briefing rigoroso da persona sem alterar fatos; o auditor recebe regras, permissões e condições vigentes e classifica a origem provável da falha (`agente`, `cliente_simulado`, `auditor`, `cadastro`, `ferramenta`, `infraestrutura`, `regra_comercial`). Falhas críticas determinísticas e do auditor aparecem separadas nos KPIs e relatórios. Auditorias são versionadas em `homologacao_auditorias` com saída bruta e `motivo_inconclusao`, permitindo reprocessar somente a auditoria (`v1 → v2`) preservando a conversa. Modalidades `10`, `30`, `100` e `Personalizado` mantêm contagem exata; reexecução direcionada cobre cenário individual, reprovados, inconclusivos e falhas críticas; erros sistêmicos (ex.: HTTP 401/403) interrompem a bateria automaticamente.

**Central de Prontidão e Modo de Treinamento.** `GET /api/v1/prontidao` executa 14 checagens determinísticas (0 chamadas OpenAI) exibidas no **Dashboard** e como pré-verificação na **Homologação**. O Modo de Treinamento (`exemplos_treinamento` + `exemplos_treinamento_versoes`) permite registrar correções pelo botão **Ensinar Maria Clara** no Laboratório e na Homologação, gerenciar e aprovar em **Maria Clara → Exemplos de treinamento**, e recuperar até 3 exemplos relevantes aprovados sem sobrescrever preços/taxas/links vigentes nem alterar prompts publicados.

**Navegação, Laboratório e revisão crítica no navegador.** Menu reorganizado em Visão Geral, Atendimento, Comercial, Inteligência e Gestão, removendo a aba duplicada **Condições V3** e mantendo **Pedidos e reservas** em **Catálogo**. O Laboratório ganhou abertura em 1 clique, 7 presets alinhados ao território oficial da franquia, bolhas estilo WhatsApp, modal de ensino e comparação de versões lado a lado. A revisão crítica pelo navegador identificou e corrigiu 6 pontos (tabela de conflitos, presets do território, formatação pt-BR de descontos/badges, badge do diagnóstico e grid de 5 colunas para os 9 KPIs da Homologação).

**Testes e evidências.** A suíte passou de 198 para **214/214** (16 novos testes integrados em `tests/v36-regressao.test.ts` cobrindo os 26 itens obrigatórios da Seção 15). `npm run typecheck` e `npm run build` encerram com `EXIT=0`. Todas as 13 capturas `.webp` e saídas de validação estão em `docs/evidencias/etapa-3.6.0-*`.

## Entregue na Etapa 3.5.1

**Causa raiz.** O formulário da 3.5.0 guardava `form.categoria` (singular) e fazia `...form` no POST. O schema `configuracaoSchema` é `.strict()` e só aceita `categorias` (plural), então a API devolvia 422 antes de criar a execução. A validação tipada estava correta; faltava separar o estado da tela do contrato HTTP.

**Payload explícito e testável.** `apps/web/src/pages/homologacao-payload.ts` monta o corpo campo a campo e valida nome, cenários, chamadas, orçamento, turnos e repetições em português. O schema estrito da API foi preservado. `tests/homologacao-351.test.ts` prova que o payload não contém `categoria`, que a API ainda recusa a chave e que a versão exata é registrada.

**Seletores no lugar de UUIDs.** `GET /api/v1/homologacao/opcoes` devolve prompts com todas as versões e conjuntos ativos com código, versão, `publicado` e blocos. A tela mostra **V2 — blocos ativos** como padrão, **V3 — inteligência comercial v1 · rascunho · 6 blocos** e qualquer versão histórica para comparação. O texto confirma “nenhum rascunho é publicado por iniciar a bateria”.

**Versão exata.** A execução grava `versaoPrompt`, `conjuntoCodigo`, `conjuntoVersao`, `conjuntoPublicado`, `promptNome`, `promptVersaoNumero`, `promptAtivo` e `versaoSistema=3.5.1`. A execução mockada registrou `v3_comercial v1`, rascunho, `base v1` ativa, sem publicar nada.

**Limites e orçamento.** `maxChamadas` é por cenário (3 a 120; padrão 40). O diagnóstico separa `chamadasMaria`, `chamadasCliente`, `chamadasFerramenta` e `chamadasAuditor`, registra `limiteChamadasAtingido`, `orcamentoAtingido` e `custoAntesDaAuditoria`. O orçamento é checado antes do turno, depois da Maria e antes da auditoria; a auditoria é reservada. O teto é aplicado também dentro do turno: `processarTurno` recebe o saldo restante e interrompe extração, resposta, retentativas, continuações e ferramentas antes de ultrapassá-lo; cliente e auditor têm uma chamada reservada cada. `tests/homologacao-351.test.ts` cobre o teto rígido.

**Estimativa em US$.** `POST /api/v1/homologacao/estimativa` calcula cenários × repetições × chamadas, tokens de entrada (limite de 4.000/chamada), saída configurada, custo em **US$**, fonte dos preços e limitação. A tela aplica 20% de margem ao orçamento. `R$` foi corrigido para `US$` na tela, na exportação Markdown, nas unidades de configuração e no comentário do cálculo.

**Teste da interface.** A tela foi aberta no navegador e testada em carregamento, modalidades, categorias, cenários, V3 em rascunho, substituição de prompt, estimativa, validação, ausência de chave e execução mockada concluída. Evidências em `docs/evidencias/etapa-3.5.1-interface-*.png`, `etapa-3.5.1-smoke.txt` e `etapa-3.5.1-mock.txt`.

**Testes.** A suíte passou de 190 para **198/198**, com oito testes novos: payload sem `categoria`, recusa da chave pela API, opções de prompts/conjuntos, estimativa US$ com 400 chamadas, recusa de menos de 3 chamadas, versão exata registrada, recusa sem chave em português e teto rígido de chamadas por turno. Typecheck e build passam.

## Entregue na Etapa 3.5

**Intenção separada de interesse.** `inferirIntencaoCompra` exige pedido direto de link, compra/fechamento explícito ou confirmação curta cuja pergunta anterior era sobre link/fechamento. “Quero saber mais”, “quanto custa”, “gostei”, “quero conhecer as condições” e respostas afirmativas a uma pergunta sobre preço não autorizam. `permissoesV3` só libera `link` e `execucao` com intenção confirmada; a URL não chega ao modelo antes disso. Cliente elegível que pede o link diretamente não percorre roteiro extra.

**Produto, mídia e parcelamento.** `consultar_produtos` devolve até três mídias oficiais por produto e a resposta anexa a imagem do produto citado, sem repetir. O Laboratório separa partes e mídias em bolhas, quebra URLs longas e usa o proxy `/media`. `calcularParcelamento` calcula tabela, desconto, valor do desconto, final, à vista, cada parcela, juros, total e diferença de arredondamento com `decimal.js`; as autorizações incluem cada parcela, `Nx` e total. A 12x só é dita sem juros quando a condição oficial confirma.

**Objeções e continuidade.** A memória comercial registra produto recomendado, em negociação, já apresentados, objeções, tentativas, preferência, orçamento e última proposta. A ordem de alternativa é T3 Smart → T3 → T2 → T1, flexível quando o cliente informa orçamento/modelo/necessidade. A primeira objeção de preço reconhece, defende valor e explora parcelamento; a persistente não reinicia a T3 Smart nem inventa condição para modelo sem preço vigente.

**Stone e canais.** A distinção entre marca mencionada, desejada e atual impede inferir uso de Stone por interesse. Fora do território, a orientação é cordial e direta ao canal oficial, sem oportunidade local, oferta Ton ou promessa de visita; `oferta_incompativel` deixou de tratar orientação legítima como oferta. O 0800 326 0506 foi cadastrado como `encaminhamento`, inativo e sem validação, até confirmação administrativa. **Maria Clara → Canais oficiais** permite cadastrar, editar, ativar/desativar, priorizar e excluir por marca, tipo, finalidade, contato, URL e contextos, com histórico/auditoria e exigência de contato e data de validação para canal ativo. `consultar_canais_oficiais` filtra contexto, finalidade e prioridade.

**Prompts V3.** Os seis blocos foram revisados em `prompts-v3.ts`: identidade “Maria Clara, especialista virtual da Stone Cariri”, minúsculas, uma pergunta, sem bordões, link só após confirmação, mídias oficiais, parcelamento real, objeções T3→T3→T2→T1 e Stone fora do território. `garantirConjuntoV3` cria nova versão de rascunho quando os blocos mudam. O banco de teste ficou com a versão 1, `publicado=false`, seis blocos; novas versões só surgem quando o conteúdo muda. **Nenhuma publicação automática ocorreu**.

**Motor de homologação.** `packages/core/src/homologacao/` contém tipos, rubrica 3.5.0 com 13 competências (mínimo 8/10, aprovação 90%), verificações determinísticas e 100 cenários em 11 categorias. `apps/api/src/homologacao/servico.ts` usa o fluxo real `processarTurno` para a Maria Clara, cliente simulado por IA e auditor por IA separados, orçamento, persistência, retomada e critérios que não contam não executado como aprovado. As rotas permitem catálogo, iniciar, pausar, retomar, cancelar, reexecutar reprovados, comparar, diagnosticar causas prováveis e exportar JSON/CSV/Markdown; exigem admin/gestor e registram auditoria. O boot retoma execuções pendentes sem depender do navegador.

**Interface.** **Laboratório → Homologação automatizada** oferece modalidades 10/30/100/personalizado, modelos separados para cliente, Maria Clara e auditor, prompt/conjunto, turnos, repetições, orçamento e estimativa; acompanha progresso, pausa/cancela/retoma, abre conversa, mídias, ferramentas, determinismo e auditoria; mostra categorias, competências, comparação e diagnóstico; exporta os três formatos.

**Testes e limitações.** A suíte passou de 179 para **190/190**, com `tests/v35.test.ts` e ajustes de contrato em seis testes antigos. Typecheck e build passam. A bateria real completa **não foi executada** por falta de orçamento autorizado; não há resultado comercial para declarar. O 0800 permanece inativo, os prompts V3 permanecem em rascunho e a Etapa 4 não foi iniciada.

## Entregue na Etapa 3.4.2

**Validação de links.** `normalizarUrl` passou a incluir query e fragmento. O link autorizado é comparado pelo endereço completo; alterar `utm_campaign`, trocar o cupom codificado no `redirect` ou acrescentar um parâmetro faz o link deixar de ser autorizado. Links fora da lista continuam bloqueados.

**Contatos e dados sensíveis.** `validarContatos` roda sobre o texto sem URLs, e a expressão de telefone ganhou limites de dígito. Números de rastreamento, atribuição e campanha dentro do link não são mais lidos como telefone. `mascararDadosSensiveis` preserva URLs inteiras e continua mascarando CPF, CNPJ, cartão, CVV e senha no texto conversacional e nos logs.

**Continuidade comercial.** O simulador reconhece confirmações afirmativas quando o objetivo pendente é apresentar condição. “Quero sim”, “Pode mandar”, “Sim”, “Manda aí”, “Pode ser”, “Claro”, “Beleza”, “Quero ver”, “Gostaria” e “Ok” apresentam tabela, desconto, final, parcelas e link sem repetir a pergunta. A apresentação foi centralizada em `respostaComCondicao`.

**Documentação.** O guia da 3.4.1 foi corrigido: condições V3 ficam em **Maria Clara → Condições V3**, não no Catálogo. O guia da 3.4.2 registra o link completo, as variantes de confirmação e o procedimento de rollback.

**Testes.** A suíte passou de 170 para **179/179**. Oito testes puros cobrem link complexo, preservação da URL, parâmetro alterado, telefone, CPF/cartão, link não autorizado e confirmações. Um teste integrado reproduz a conversa com T3 Smart a R$ 194,88, 25%, R$ 146,16, 12x, link complexo e “Quero sim.”, sem resposta segura, bloqueios ou respostas rejeitadas. A qualidade do GPT-4.1 Mini real continua sem medição e **não** foi declarada aprovada.

## Entregue na Etapa 3.4.1

**Recomendação padrão.** O serviço comercial calcula `produtoSugerido`, com T3 Smart como padrão para perfil Ton convencional. O cliente não precisa repetir o modelo. O planejador e a ferramenta de preço usam `fatos.modelo ?? produtoSugerido.nome`. A normalização de produto foi centralizada em `apps/api/src/produto-util.ts` e passou a reconhecer nome, código, ID e palavras, inclusive `t3_smart` com underscore.

**Preço e oferta coerentes.** `permissoesV3` calcula a oferta antes do preço. Oferta convencional exige preço e link vigentes; oferta autorizada libera o preço correspondente. A pronta entrega não libera o preço convencional e Stone continua sem preço Ton. O link deixou de exigir estágio de funil que o laboratório não avança sozinho. As restrições do turno orientam apresentar tabela, desconto, final e parcelas sem pedir autorização ao cliente.

**Fonte única V3.** `listarCondicoesVigentes(hoje)` retorna a última versão publicada e vigente por fluxo e produto. `consultar_preco_publico`, `obter_link_ton`, `consultar_ofertas_e_taxas` e `recalcularAutorizacoes` usam somente `condicoes_fluxo` no V3. Ofertas legadas continuam disponíveis para o V2 e não são misturadas. A autorização inclui tabela, desconto, valor do desconto, valor final, parcelas e link, com o nome do produto no contexto do validador.

**Comportamentos corrigidos.** A agente não pede CPF, CNPJ ou endereço antes do preço na Ton convencional. Não pede autorização para informar um preço já liberado. A pendência de faturamento desaparece quando o cliente já informou faturamento, volume de cartão ou faturamento total. “No pix” e “no cartão” não são objeções. A resposta após o volume reconhece que o cliente já vende no cartão e avança para a T3 Smart. O simulador deixou de tratar “no cartão” como pedido de senha ou número de cartão.

**Catálogo e laboratório.** A aba Ofertas usa `apps/web/src/lib/datas.ts`, que tolera `null`, `YYYY-MM-DD`, ISO completo e data inválida, eliminando o `RangeError: Invalid time value`. O painel do laboratório destaca o turno selecionado, separa argumentos, retorno e erro de cada ferramenta, mostra contexto V3, motivos, restrições, versões e respostas rejeitadas. O rodapé identifica a versão 3.4.1.

**Testes.** A suíte passou de 165 para **170/170**. Foram adicionados dois testes de regressão da conversa obrigatória, um teste do parser de datas e dois testes puros de extração e objeção. A bateria de 50 cenários registrou 45 aprovados, 0 falhas e 5 não executados. A conversa obrigatória está em `docs/evidencias/etapa-3.4.1-conversa.md`; a resposta final apresenta R$ 191,88, 25%, R$ 143,91, 12x e o link de teste. A qualidade do GPT-4.1 Mini real continua sem medição e **não** foi declarada aprovada.

## Entregue na Etapa 3.4

**Intenção e contexto.** `packages/core/src/comercial/v3.ts` separa aquisição inicial, troca de concorrente, compra adicional Ton, suporte, onboarding e desistência. O contexto compacto leva ao modelo fatos já conhecidos, objetivo pendente, perfil e território, reduzindo perguntas repetidas. Troca de concorrente não é suporte; compra adicional Ton não é venda convencional automática.

**Permissões independentes.** Informação geral, recomendação, preço público, oferta, link, execução e encaminhamento têm autorizações separadas e motivo de bloqueio. É possível explicar sem recomendar, recomendar sem ofertar e ofertar sem executar. A IA não ganha autoridade sobre classificação, território, elegibilidade, preço, desconto ou pagamento.

**Prompts V2 e V3.** Os seis blocos V3 foram extraídos exatamente do arquivo aprovado. O V2 continua disponível no laboratório e permanece como conjunto padrão; o V3 nasce em rascunho e só é publicado por ato explícito do administrador. Nenhuma publicação automática ocorreu.

**Fluxos comerciais.** Ton convencional prioriza T3 Smart, usa T3 como alternativa e só apresenta 25% com link oficial vigente, até 12x. Pronta entrega exige mesmo CPF, T3 Smart, preço integral, Pix/cartão antecipado, frete grátis, 1–5 dias úteis e uma das cinco cidades. Stone é pré-venda/encaminhamento, sem taxa, proposta ou checkout. Cidades brasileiras válidas fora do território são distinguidas de nomes desconhecidos.

**Pedidos e reservas.** As tabelas `pedidos_diretos`, `reservas_estoque`, `pagamentos_pedido`, `eventos_comerciais`, `encaminhamentos` e `tarefas_followup` foram criadas na migration `0009_v3_fluxos_pedidos.sql`. A criação é idempotente; a reserva é transacional e não deixa estoque negativo; CPF é armazenado apenas como hash e máscara; não há cartão, CVV ou senha. Comprovante não confirma pagamento: a confirmação é manual, exclusiva de admin/gestor, auditada e sem ferramenta exposta à IA. Logística só é liberada após pagamento confirmado e reserva válida.

**Follow-up e worker.** A cadência é 30 min, +2h, dia seguinte, +1 dia e +12h, em `America/Fortaleza`, com horário comercial para envios ativos; o atendimento receptivo continua 24h. Resposta, opt-out, comprovante pendente, pagamento ou encaminhamento pausam a cadência. O worker expira reservas e enfileira mensagem candidata em simulação, sem enviar WhatsApp real.

**Painel e API.** A aba “condições V3” edita condições, links, estoque e status. A aba “pedidos e reservas” lista pedidos, confirma pagamento e cancela com papel admin/gestor e auditoria.

**Correções durante a bateria.** Eventos comerciais passaram a participar da mesma transação do pedido; datas `date` do PostgreSQL passaram a ser normalizadas antes da comparação de vigência; a busca de produto prioriza código/nome exatos para não confundir T3 com T3 Smart; a extração simulada reconhece “estou abrindo uma loja”.

**Testes.** A suíte da 3.4 fechou em **165/165**; após as revisões 3.4.1 e 3.4.2 está em 179/179. A bateria de 50 cenários registrou 45 aprovados, 0 falhas e 5 não executados (17, 19, 20, 21 e 24), por dependerem de LLM real ou fixture comercial oficial. Typecheck e build retornam EXIT=0. A qualidade comercial **não** está aprovada: depende da homologação humana.

## Entregue na Etapa 3.3

**Princípio.** O backend controla permissões comerciais; a IA controla a conversa. Classificação, território, elegibilidade, condições, descontos, links, transições e ações externas continuam determinísticos. A próxima ação passou a indicar uma necessidade pendente, não a próxima mensagem obrigatória.

**Quatro níveis.** `avaliacao.niveisPermissao` separa informação geral, recomendação personalizada, oferta comercial e execução comercial. O laboratório exibe os níveis no diagnóstico. É possível explicar sem recomendar, recomendar sem ofertar e ofertar sem executar.

**Catálogo e validador.** `consultar_produtos` é sempre exposto como catálogo informativo, sem preços, taxas ou links. O validador deixou de bloquear qualquer menção a “taxa”, “oferta” ou “promoção”: a oferta só é bloqueada com valor, desconto, cupom, promoção, link ou condição numérica. Menção neutra a produto é permitida; recomendação exige marcador de escolha ou indicação. `orientacaoCorrecao` oferece alternativas ao modelo.

**Qualificação flexível.** O prompt prioriza responder à dúvida do cliente antes de retomar a qualificação. Ausência de faturamento não encerra a conversa nem aciona humano; o fallback comercial explica soluções e retoma a coleta. Objeções foram ampliadas para “mercado pago”, “já uso” e “outra maquininha”.

**Diagnóstico.** `respostasRejeitadas` são mascaradas e persistidas com motivo, problemas e texto recusado. `encaminhamentoHumano` e `objetivoPendente` entram no diagnóstico. A correção do registro de resultados de ferramentas elimina retorno antecipado.

**Prompts.** Os prompts V2 publicados e seus rascunhos existentes não foram alterados. Nenhuma versão foi publicada automaticamente. A suíte passou de 87 para 90 testes, todos aprovados. O diagnóstico e o checklist estão em `docs/evidencias/etapa-3.3-diagnostico.md` e `docs/evidencias/etapa-3.3-criterios.md`.

## Entregue na Etapa 3.2

**Causa raiz e autoridade.** `recalcularAutorizacoes` passou a filtrar ofertas e cupons pela marca de atendimento e por `podeApresentarOferta`; `consultar_ofertas_e_taxas` e `consultar_produtos` filtram marca/perfil. O backend continua decidindo classificação, território, intenção validada, elegibilidade, oferta, produtos, descontos e próxima ação. O diagnóstico completo está em `docs/evidencias/etapa-3.2-diagnostico.md`.

**Intenção e naturalidade.** `inferirComercialDaMensagem` reconhece “quero a maquininha”, “a primeira”, cliente existente, suporte, cancelamento, recrutamento e negócio em operação, sem confundir intenção inicial com compra confirmada. Fatos já conhecidos não são reperguntados e o pedido de preço não exige nova autorização quando o perfil é elegível.

**Prompts dinâmicos.** `selecionarBlocosPrompt` mantém base, identidade e comunicação; inclui técnicas por estágio, Stone/Ton apenas quando pertinentes e objeções apenas quando detectadas. Perfil indefinido prioriza qualificação. Os prompts V2 editáveis no banco e suas versões ativas não foram alterados.

**Validador semântico.** `validarRecomendacaoComercial` identifica produto, marca e marcadores de recomendação e bloqueia `produto_nao_autorizado`, `recomendacao_marca_incompativel` e `oferta_incompativel` mesmo sem preço ou taxa. Menções neutras ou negativas continuam permitidas; a resposta segura registra o motivo.

**Ferramentas e consumo.** `selecionarFerramentas` expõe apenas o subconjunto elegível do turno e retira `extrair_informacoes` da resposta. O histórico foi limitado a 8 mensagens, resultados de ferramentas são compactados e o adaptador captura `cached_tokens`. A comparação estática caiu de 16.137 para 9.299 tokens estimados (−42,4%), sem alegar economia de faturamento real.

**Laboratório e migration.** A migration `0008_diagnostico_turno.sql` adiciona `mensagens_teste.diagnostico jsonb`. O laboratório permite inspecionar cada turno com fatos, classificação, intenção, território, funil, próxima ação, motivo, permissões, blocos, ferramentas, bloqueios, tokens e custo. O modo simulado também respeita as permissões de ferramentas.

**Testes.** A suíte passou de 79 para 87 testes, cobrindo os 14 cenários obrigatórios e a regressão do modo simulado. Typecheck e build passam. A qualidade do modelo OpenAI real continua pendente de homologação.

## Entregue na Etapa 3.1

**Correções da revisão do ZIP.** O `Dockerfile` agora define `ENTRYPOINT` para o entrypoint de migrations/seed/administrador e mantém o `CMD` da API; o worker continua usando `SKIP_SETUP=true`. O Compose passou a exigir `POSTGRES_PASSWORD` não padrão, e `scripts/preparar-compose.sh` gera `.env` com JWT, senha do administrador e senha do PostgreSQL aleatórios, coerente com `NODE_ENV=production`. O guia explica a primeira publicação a partir do ZIP, sem `.git`, com terminal ou GitHub Desktop. A rotina `garantirAdmin` preserva `auth_user_id` em reinícios e deploys; há teste de regressão para isso.


**Extração real e reavaliação.** `ProvedorOpenAI` solicita JSON schema (`text.format`) e devolve fatos tipados; `sanitizarFatosIA` valida tipos, enums e valores antes da memória. A ferramenta `extrair_informacoes` atualiza a memória, registra correções e dispara nova avaliação determinística de classificação, intenção e território antes da resposta. `ProvedorSimulado` mantém a extração por regex, exclusiva do modo simulado.

**Contexto comercial, links e contatos.** O validador considera cliente, produto, plano, bandeira, modalidade, parcelas, faturamento, prazo, promoção e vigência; oferta vencida, futura, inativa ou em rascunho não é usada em atendimento real. URLs são comparadas por igualdade, sem prefixo; link de contratação e canal oficial são tipos distintos; o link de contratação depende da etapa comercial. Contatos só passam quando publicados, ativos e compatíveis.

**Calculadora e orçamento.** A ferramenta de cálculo consulta a taxa por `taxaId` ou combinação validada, aplica a faixa de faturamento e confere o valor líquido antes de apresentar. Hipóteses são explicitamente não oficiais. `estimarCustoMaximoTurno` considera histórico, tamanho do prompt, chamadas sucessivas, ferramentas e tokens; reservas por sessão impedem estouro por requisições simultâneas. Custos são persistidos mesmo em falha ou bloqueio, e `mensagens_teste.simulado` separa consumo simulado e real.

**Testes do adaptador.** `tests/openai.test.ts` cobre múltiplas ferramentas, fatos atualizados, continuação, autenticação, timeout, limites e respostas incompletas com HTTP simulado no formato Responses API. Isso valida o adaptador, não a qualidade do modelo real.

**Homologação e autenticação.** O painel consulta `/api/v1/auth/config` e usa o Supabase Auth quando configurado, sem expor a service_role; a API valida o JWT por JWKS e exige `perfis.auth_user_id`. O modo local continua funcional. O Dockerfile agora copia o entrypoint e inclui o CLI de administrador; o guia cobre GitHub privado, Railway API/worker, Supabase, OpenAI, HTTPS, migrations, health check, volume e primeiro acesso.

## Entregue na Etapa 3

**Correção obrigatória da classificação.** Em `packages/core/src/comercial/classificacao.ts`, um negócio que ainda não opera e não informa faturamento projetado permanece `indefinido`, com estágio `em_qualificacao` e motivo `projetado_ausente`. O faturamento informado e as faixas não são usados como substitutos. A regressão está em `tests/regras-comerciais.test.ts`.

**Motor e provedores.** `packages/core/src/ia/` concentra contratos, composição do prompt, validação, memória, custo e schemas de ferramentas. A API orquestra o turno em `apps/api/src/ia/servico.ts`; `ProvedorSimulado` responde sem rede e `ProvedorOpenAI` usa `/responses` com continuação de ferramentas. A chave fica apenas no backend; sem chave válida, o modo OpenAI é recusado e o modo simulado continua disponível.

**Ferramentas e regras determinísticas.** A IA pode extrair fatos, consultar classificação/intenção/território, produtos, ofertas e taxas vigentes, calculadora, conhecimento e canais oficiais, solicitar intervenção e propor ações. Perfil, estágio, oferta e desconto continuam calculados pelo domínio da Etapa 2; o modelo não sobrescreve essas decisões.

**Validação e segurança.** O validador reduz até quatro mensagens para três, força minúsculas preservando links e cupons, limita tamanho e bloqueia taxas, preços, descontos, links e contatos não autorizados, pedidos de senha/cartão, revelação de prompt/credenciais, promessas e ofertas incompatíveis. Falhas persistentes geram resposta segura e pedido de intervenção humana, com registro para auditoria.

**Memória.** O histórico recente, a memória estruturada em `sessoes_teste.memoria` e o resumo são persistidos e enviados ao modelo. Correções do cliente substituem fatos anteriores; o validador de extração descarta tentativas de alterar perfil, estágio ou canal.

**Painel Inteligência.** Permite editar identidade, prompt principal, instruções Ton e Stone, comunicação, técnicas, objeções, conhecimento e parâmetros; lista versões, ativa, compara e restaura. Rascunhos podem ser escolhidos no laboratório sem alterar a versão publicada.

**Laboratório.** Chat isolado com leads sintéticos `is_teste=true`, telefone `teste:<uuid>` e origem `teste`; mostra respostas separadas, fatos extraídos, classificação, intenção, território, estágio, ferramentas, erros/bloqueios, tokens e custo estimado. Permite reiniciar, consultar sessões anteriores e avaliar respostas. Não cria conversas, mensagens, oportunidades, follow-ups ou vendas reais.

**Limitações desta etapa.** Não há chave real da OpenAI neste ambiente, portanto a qualidade do modelo real não foi validada; somente o provedor simulado foi exercitado de ponta a ponta. O custo exibido é uma estimativa configurável, não o faturamento confirmado da OpenAI. A Etapa 4, com os fluxos comerciais completos, não foi iniciada.

## Entregue na Etapa 2

**Regras puras em `packages/core/src/comercial/`.** `classificacao.ts` aplica o limite configurável, projeção para negócio não inaugurado, faixas ambíguas, contradições e ausência de faturamento. `territorio.ts` compara municípios do IBGE com a lista ativa e distingue município válido fora da franquia de nome desconhecido ou homônimo. `intencao.ts` separa nova contratação, contratação adicional, suporte, cancelamento, relacionamento, dúvida, recrutamento e outros. `funil.ts` contém as transições permitidas de Ton e Stone. `ia.ts` define os fatos que a futura IA pode extrair e remove tentativas de alterar perfil, estágio ou canal.

**Persistência e histórico.** A migration `supabase/migrations/0004_regras_comerciais.sql` adiciona ao lead a intenção detalhada, o status da classificação, o resultado territorial e a próxima ação; cria `classificacoes_comerciais`, `intencoes_lead`, `transicoes_funil`, `acoes_comerciais_pendentes` e `taxas_snapshots`. Reclassificações preservam o perfil anterior, cancelam ações pendentes incompatíveis e invalidam oportunidade Stone quando o perfil deixa de ser Stone. `oportunidades_stone.lead_id` continua único, portanto o encaminhamento é idempotente.

**API interna.** `POST /api/v1/comercial/avaliar` devolve classificação, território, intenção, funil, próxima ação e contexto da IA. `POST /api/v1/comercial/leads` cria ou atualiza pelo telefone normalizado, registra histórico e aceita reclassificação manual com justificativa. `GET /api/v1/comercial/leads/:id` devolve lead, histórico e ações pendentes. `POST /api/v1/comercial/leads/:id/transicoes` valida a máquina de estados. `POST /api/v1/comercial/taxas/:taxaId/snapshots` grava o snapshot idempotente da taxa efetivamente usada.

**Limitações desta etapa.** Não há integração real com OpenAI, WhatsApp ou CRM; não há interface nova de laboratório. A IA futura deverá chamar os contratos determinísticos, nunca substituí-los. O snapshot de taxa é preparado para a negociação, mas só será automático quando o fluxo de apresentação de oferta for implementado.

## Entregue na Etapa 1

**Migration incremental.** `supabase/migrations/0003_comercial.sql` cria o enum `estado_publicacao`, o enum `tipo_desconto_cupom`, o trigger `fn_sincroniza_estado_ativo` (ativo = publicado), as colunas `estado`, `promocao_inicio` e `promocao_fim`, as tabelas `cupons` e `ofertas_versoes`, a coluna `oferta_versao_id` em `vendas_ton`, a view `historico_comercial` e as políticas RLS das novas tabelas. Ofertas e taxas existentes ficaram em rascunho.

**Seed idempotente.** Ofertas nascem em rascunho; o `not exists` não considera mais `ativo`, portanto não reativa oferta desativada pela operação. Configurações usam `on conflict do nothing` e não restauram valor alterado.

**Regras puras.** `packages/core/src/dinheiro.ts` usa `decimal.js` para calcular taxa, oferta e cupom com arredondamento comercial. `packages/core/src/credenciais.ts` bloqueia credenciais padrão quando `NODE_ENV=production`.

**Validação tipada.** `packages/shared/src/configuracoes.ts` mantém um registry com tipo, limites, opções, pares mínimo/máximo e mensagens em português. `packages/shared/src/comercial.ts` concentra os schemas de produto, oferta, cupom, taxa e calculadora.

**API.** Rotas de produtos (CRUD, ativar/desativar, upload multipart local em `storage/produtos`, mídia por URL), ofertas (CRUD, publicação com link obrigatório e versões), cupons, taxas (filtros, vigentes, exportação e importação CSV com rejeições 207), faixas de faturamento, calculadora e histórico comercial. Erros continuam em `application/problem+json`.

**Painel.** Catálogo com abas de produtos, ofertas, cupons e histórico; editor de produto com fotos, características, benefícios e prioridade; publicação de ofertas com snapshot imutável; taxas com faixa de faturamento, vigência, promoção, CSV e calculadora; configurações com editor tipado por parâmetro. Interface em pt-BR, responsiva, na identidade visual existente.

**Correções desta etapa.** A tabela de taxas foi compactada em telas menores para manter as ações visíveis; a data ISO da API passou a ser formatada sem quebrar a página; o nome do produto passou a aparecer na aba de ofertas; o CSV rejeita percentual e parcelas vazios em vez de convertê-los em zero.

## Evidências

| Evidência | Arquivo |
|---|---|
| Relatório completo de entrega da Etapa 3.6.0 | [`ENTREGA-ETAPA-3.6.0.md`](ENTREGA-ETAPA-3.6.0.md) |
| Guia operacional de atualização e uso da versão 3.6.0 | [`13-guia-3.6.0.md`](13-guia-3.6.0.md) |
| Saída final de `npm test` (214/214, incluindo 26 itens da 3.6.0) | [`evidencias/etapa-3.6.0-testes.txt`](evidencias/etapa-3.6.0-testes.txt) |
| Typecheck e build da Etapa 3.6.0 | [`evidencias/etapa-3.6.0-typecheck.txt`](evidencias/etapa-3.6.0-typecheck.txt) e [`evidencias/etapa-3.6.0-build.txt`](evidencias/etapa-3.6.0-build.txt) |
| Interface 3.6.0 — Dashboard e Central de Prontidão | [`evidencias/etapa-3.6.0-01-dashboard-prontidao.webp`](evidencias/etapa-3.6.0-01-dashboard-prontidao.webp) |
| Interface 3.6.0 — Conflitos cadastrais (modal e tabela resolvida) | [`evidencias/etapa-3.6.0-02-catalogo-conflito-modal.webp`](evidencias/etapa-3.6.0-02-catalogo-conflito-modal.webp) e [`evidencias/etapa-3.6.0-02b-catalogo-conflito-resolvido.webp`](evidencias/etapa-3.6.0-02b-catalogo-conflito-resolvido.webp) |
| Interface 3.6.0 — Catálogo unificado, condições e editor completo com garantia/fotos | [`evidencias/etapa-3.6.0-03-catalogo-produtos.webp`](evidencias/etapa-3.6.0-03-catalogo-produtos.webp), [`evidencias/etapa-3.6.0-04-catalogo-condicoes-modal.webp`](evidencias/etapa-3.6.0-04-catalogo-condicoes-modal.webp) e [`evidencias/etapa-3.6.0-05-catalogo-produto-fotos-garantia.webp`](evidencias/etapa-3.6.0-05-catalogo-produto-fotos-garantia.webp) |
| Interface 3.6.0 — Maria Clara → Exemplos de treinamento | [`evidencias/etapa-3.6.0-06-inteligencia-treinamento.webp`](evidencias/etapa-3.6.0-06-inteligencia-treinamento.webp) |
| Interface 3.6.0 — Laboratório WhatsApp, preset Stone (Barbalha) e modal Ensinar | [`evidencias/etapa-3.6.0-07-laboratorio-chat-whatsapp.webp`](evidencias/etapa-3.6.0-07-laboratorio-chat-whatsapp.webp), [`evidencias/etapa-3.6.0-07b-laboratorio-barbalha-stone.webp`](evidencias/etapa-3.6.0-07b-laboratorio-barbalha-stone.webp) e [`evidencias/etapa-3.6.0-08-laboratorio-ensinar-modal.webp`](evidencias/etapa-3.6.0-08-laboratorio-ensinar-modal.webp) |
| Interface 3.6.0 — Homologação (pré-verificação, relatório 10/10 e auditoria reprocessada v2) | [`evidencias/etapa-3.6.0-09-homologacao-preverificacao.webp`](evidencias/etapa-3.6.0-09-homologacao-preverificacao.webp), [`evidencias/etapa-3.6.0-10-homologacao-relatorio-consumo.webp`](evidencias/etapa-3.6.0-10-homologacao-relatorio-consumo.webp) e [`evidencias/etapa-3.6.0-11-homologacao-cenario-reprocessado.webp`](evidencias/etapa-3.6.0-11-homologacao-cenario-reprocessado.webp) |
| Guia da Etapa 3.5 | [`13-guia-3.5.md`](13-guia-3.5.md) |
| Arquitetura da homologação | [`etapa-3.5-arquitetura-homologacao.md`](etapa-3.5-arquitetura-homologacao.md) |
| Diagnóstico de causas da Etapa 3.5 | [`etapa-3.5-diagnostico-causas.md`](etapa-3.5-diagnostico-causas.md) |
| Relatório da Etapa 3.5 | [`etapa-3.5-relatorio.md`](etapa-3.5-relatorio.md) |
| Saída final de `npm test` (190/190) | [`evidencias/etapa-3.5-testes.txt`](evidencias/etapa-3.5-testes.txt) |
| Typecheck e build da Etapa 3.5 | [`evidencias/etapa-3.5-typecheck.txt`](evidencias/etapa-3.5-typecheck.txt) e [`evidencias/etapa-3.5-build.txt`](evidencias/etapa-3.5-build.txt) |
| Migrations e seed da Etapa 3.5 | [`evidencias/etapa-3.5-migrations.txt`](evidencias/etapa-3.5-migrations.txt) e [`evidencias/etapa-3.5-seed.txt`](evidencias/etapa-3.5-seed.txt) |
| Smoke HTTP e catálogo de homologação | [`evidencias/etapa-3.5-smoke.txt`](evidencias/etapa-3.5-smoke.txt) |
| Guia da Etapa 3.4.2 | [`13-guia-3.4.2.md`](13-guia-3.4.2.md) |
| Diagnóstico de causas da Etapa 3.4.2 | [`etapa-3.4.2-diagnostico-causas.md`](etapa-3.4.2-diagnostico-causas.md) |
| Relatório da Etapa 3.4.2 | [`etapa-3.4.2-relatorio.md`](etapa-3.4.2-relatorio.md) |
| Conversa obrigatória da Etapa 3.4.2 | [`evidencias/etapa-3.4.2-conversa.md`](evidencias/etapa-3.4.2-conversa.md) |
| Saída final de `npm test` (179/179) | [`evidencias/etapa-3.4.2-testes.txt`](evidencias/etapa-3.4.2-testes.txt) |
| Typecheck e build da Etapa 3.4.2 | [`evidencias/etapa-3.4.2-typecheck.txt`](evidencias/etapa-3.4.2-typecheck.txt) e [`evidencias/etapa-3.4.2-build.txt`](evidencias/etapa-3.4.2-build.txt) |
| Guia da Etapa 3.4.1 | [`13-guia-3.4.1.md`](13-guia-3.4.1.md) |
| Diagnóstico de causas da Etapa 3.4.1 | [`etapa-3.4.1-diagnostico-causas.md`](etapa-3.4.1-diagnostico-causas.md) |
| Relatório da Etapa 3.4.1 | [`etapa-3.4.1-relatorio.md`](etapa-3.4.1-relatorio.md) |
| Conversa obrigatória da Etapa 3.4.1 | [`evidencias/etapa-3.4.1-conversa.md`](evidencias/etapa-3.4.1-conversa.md) |
| Saída final de `npm test` (170/170) | [`evidencias/etapa-3.4.1-testes.txt`](evidencias/etapa-3.4.1-testes.txt) |
| Typecheck e build da Etapa 3.4.1 | [`evidencias/etapa-3.4.1-typecheck.txt`](evidencias/etapa-3.4.1-typecheck.txt) e [`evidencias/etapa-3.4.1-build.txt`](evidencias/etapa-3.4.1-build.txt) |
| Guia da Etapa 3.4 | [`13-guia-3.4.md`](13-guia-3.4.md) |
| Diagnóstico da Etapa 3.4 | [`evidencias/etapa-3.4-diagnostico.md`](evidencias/etapa-3.4-diagnostico.md) |
| Checklist de homologação da Etapa 3.4 | [`evidencias/etapa-3.4-checklist-homologacao.md`](evidencias/etapa-3.4-checklist-homologacao.md) |
| Relatório dos 50 cenários | [`evidencias/etapa-3.4-relatorio-cenarios.md`](evidencias/etapa-3.4-relatorio-cenarios.md) |
| Resultados brutos dos 50 cenários | [`evidencias/cenarios-50-resultados.json`](evidencias/cenarios-50-resultados.json) |
| Pendências e limitações | [`evidencias/etapa-3.4-pendencias.md`](evidencias/etapa-3.4-pendencias.md) |
| Notas de implementação da Etapa 3.4 | [`evidencias/etapa-3.4-notas-implementacao.md`](evidencias/etapa-3.4-notas-implementacao.md) |
| Saída final de `npm test` (165/165) | [`evidencias/etapa-3.4-testes.txt`](evidencias/etapa-3.4-testes.txt) |
| Typecheck da Etapa 3.4 | [`evidencias/etapa-3.4-typecheck.txt`](evidencias/etapa-3.4-typecheck.txt) |
| Build da Etapa 3.4 | [`evidencias/etapa-3.4-build.txt`](evidencias/etapa-3.4-build.txt) |
| Guia de implantação para homologação | [`12-guia-implantacao.md`](12-guia-implantacao.md) |
| Diagnóstico da causa raiz e correções da Etapa 3.3 | [`evidencias/etapa-3.3-diagnostico.md`](evidencias/etapa-3.3-diagnostico.md) |
| Checklist de aceitação da Etapa 3.3 | [`evidencias/etapa-3.3-criterios.md`](evidencias/etapa-3.3-criterios.md) |
| Saída final de `npm test` (90/90) | [`evidencias/etapa-3.3-testes.txt`](evidencias/etapa-3.3-testes.txt) |
| Typecheck da Etapa 3.3 | [`evidencias/etapa-3.3-typecheck.txt`](evidencias/etapa-3.3-typecheck.txt) |
| Build da Etapa 3.3 | [`evidencias/etapa-3.3-build.txt`](evidencias/etapa-3.3-build.txt) |
| Laboratório com níveis de permissão e catálogo informativo | [`evidencias/etapa-3.3-laboratorio.webp`](evidencias/etapa-3.3-laboratorio.webp) |
| Diagnóstico da causa raiz e correções da Etapa 3.2 | [`evidencias/etapa-3.2-diagnostico.md`](evidencias/etapa-3.2-diagnostico.md) |
| Checklist de aceitação da Etapa 3.2 | [`evidencias/etapa-3.2-criterios.md`](evidencias/etapa-3.2-criterios.md) |
| Saída final de `npm test` (87/87) | [`evidencias/etapa-3.2-testes.txt`](evidencias/etapa-3.2-testes.txt) |
| Typecheck da Etapa 3.2 | [`evidencias/etapa-3.2-typecheck.txt`](evidencias/etapa-3.2-typecheck.txt) |
| Build da Etapa 3.2 | [`evidencias/etapa-3.2-build.txt`](evidencias/etapa-3.2-build.txt) |
| Comparação de composição de tokens | [`evidencias/etapa-3.2-tokens.json`](evidencias/etapa-3.2-tokens.json) |
| Laboratório com inspeção por turno | [`evidencias/etapa-3.2-laboratorio.webp`](evidencias/etapa-3.2-laboratorio.webp) |
| Critérios e checklist da Etapa 3.1 | [`evidencias/etapa-3.1-criterios.md`](evidencias/etapa-3.1-criterios.md) |
| Saída final de `npm test` (79/79, incluindo as etapas anteriores) | [`evidencias/etapa-3.1-testes.txt`](evidencias/etapa-3.1-testes.txt) |
| Typecheck final | [`evidencias/etapa-3.1-typecheck.txt`](evidencias/etapa-3.1-typecheck.txt) |
| Build final | [`evidencias/etapa-3.1-build.txt`](evidencias/etapa-3.1-build.txt) |
| Conversas simuladas e consumo separado | [`evidencias/etapa-3.1-conversas.txt`](evidencias/etapa-3.1-conversas.txt) |
| Evidência HTTP do adaptador OpenAI simulado | [`evidencias/etapa-3.1-openai-http.txt`](evidencias/etapa-3.1-openai-http.txt) |
| Tela de login do painel | [`evidencias/etapa-3.1-login.png`](evidencias/etapa-3.1-login.png) |
| Laboratório com consumo simulado/real separado | [`evidencias/etapa-3.1-laboratorio.png`](evidencias/etapa-3.1-laboratorio.png) |
| Saída histórica de `npm test` da Etapa 3 (65/65) | [`evidencias/etapa-3-testes.txt`](evidencias/etapa-3-testes.txt) |
| Typecheck da Etapa 3 | [`evidencias/etapa-3-typecheck.txt`](evidencias/etapa-3-typecheck.txt) |
| Build da Etapa 3 | [`evidencias/etapa-3-build.txt`](evidencias/etapa-3-build.txt) |
| Conversas simuladas dos cinco perfis | [`evidencias/etapa-3-conversas.txt`](evidencias/etapa-3-conversas.txt) |
| Checklist de aceitação e requisitos da Etapa 3 | [`evidencias/etapa-3-criterios.md`](evidencias/etapa-3-criterios.md) |
| Painel Inteligência | [`evidencias/etapa-3-inteligencia.webp`](evidencias/etapa-3-inteligencia.webp) |
| Laboratório com sessão Ton, ferramentas e custo | [`evidencias/etapa-3-laboratorio.webp`](evidencias/etapa-3-laboratorio.webp) |
| Saída histórica de `npm test` da Etapa 2 (50/50) | [`evidencias/etapa-2-testes.txt`](evidencias/etapa-2-testes.txt) |
| Typecheck e build da Etapa 2 | [`evidencias/etapa-2-build.txt`](evidencias/etapa-2-build.txt) |
| Fluxo HTTP de avaliação, lead, transição e território fora | [`evidencias/etapa-2-http.txt`](evidencias/etapa-2-http.txt) |
| Checklist de aceitação da Etapa 2 | [`evidencias/etapa-2-criterios.md`](evidencias/etapa-2-criterios.md) |
| Saída histórica de `npm test` da Etapa 1 (39/39) | [`evidencias/etapa-1-testes.txt`](evidencias/etapa-1-testes.txt) |
| Typecheck e build | [`evidencias/etapa-1-build.txt`](evidencias/etapa-1-build.txt) |
| Fluxo HTTP: produto, oferta, calculadora, taxa sobreposta, CSV e parâmetro inválido | [`evidencias/etapa-1-http.txt`](evidencias/etapa-1-http.txt) |
| Critérios de aceitação e requisitos adicionais | [`evidencias/etapa-1-criterios.md`](evidencias/etapa-1-criterios.md) |
| Catálogo: produtos | [`evidencias/etapa-1-catalogo-produtos.webp`](evidencias/etapa-1-catalogo-produtos.webp) |
| Catálogo: editor de produto | [`evidencias/etapa-1-produto-editor.webp`](evidencias/etapa-1-produto-editor.webp) |
| Catálogo: ofertas | [`evidencias/etapa-1-catalogo-ofertas.webp`](evidencias/etapa-1-catalogo-ofertas.webp) |
| Catálogo: cupons | [`evidencias/etapa-1-catalogo-cupons.webp`](evidencias/etapa-1-catalogo-cupons.webp) |
| Taxas e calculadora | [`evidencias/etapa-1-taxas-calculadora.webp`](evidencias/etapa-1-taxas-calculadora.webp) |
| Editor de taxa com faixa de faturamento | [`evidencias/etapa-1-taxa-editor.webp`](evidencias/etapa-1-taxa-editor.webp) |
| Taxa sobreposta rejeitada | [`evidencias/etapa-1-taxa-sobreposta.webp`](evidencias/etapa-1-taxa-sobreposta.webp) |
| Configurações com editor tipado | [`evidencias/etapa-1-configuracoes.webp`](evidencias/etapa-1-configuracoes.webp) |
| Validação de parâmetro fora do limite | [`evidencias/etapa-1-configuracao-validacao.webp`](evidencias/etapa-1-configuracao-validacao.webp) |
| Dashboard atualizado | [`evidencias/etapa-1-dashboard.webp`](evidencias/etapa-1-dashboard.webp) |

## Regressão da Etapa 0

A suíte completa continua passando: autenticação local, RLS, configurações, usuários, migrations, seed, catálogo, taxas e políticas por perfil. Nenhum componente da Etapa 0 ou da Etapa 1 foi removido ou refatorado sem necessidade. O painel continua servido pela própria API, sem dependência do Manus em runtime.

## Pendências registradas

| Pendência | Impacto | Trava |
|---|---|---|
| Planilha oficial de taxas para conferir os 20 casos da calculadora | Os percentuais seguem em rascunho e não entram no atendimento | Publicação real das taxas |
| Primeira execução do Docker Compose em máquina com Docker | Validação do empacotamento | Nenhuma etapa de código |
| Execução do workflow de CI em repositório GitHub | Validação remota | Nenhuma etapa de código |
| Primeiro deploy no Railway e volume `/app/storage` | O Dockerfile, entrypoint e guia estão prontos; falta executar com as contas da operação | Homologação |
| Integração com Supabase Storage | Fotos seguem no volume local do Railway | Migração futura, sem bloquear a homologação |
| Primeiro login real pelo Supabase e vínculo do administrador | O código do painel e da API está pronto; falta configurar o projeto e validar com credenciais reais | Homologação |
| Número e token do WhatsApp Business | Integração real | Etapa 5 |
| Chave da OpenAI e validação do modelo real | O modo simulado cobre desenvolvimento e testes; a qualidade do modelo real não foi validada | Atendimento real |
| Homologação real da Etapa 3.4.2 pelo proprietário | A conversa obrigatória foi validada no modo simulado com link complexo, T3 Smart, 25%, R$ 146,16, 12x e “Quero sim.”; falta repetir com GPT-4.1 Mini real no Railway, usar um link real da operação e avaliar naturalidade, objeções e fechamento | Aceite da etapa |
| Bateria real de 100 cenários da Etapa 3.5 | O motor, a rubrica, os cenários e o painel estão prontos; falta autorizar orçamento e executar com OpenAI real, preferencialmente 3 repetições nos críticos | Aceite comercial da 3.5 |
| Homologação comercial real da Etapa 3.6.0 com OpenAI real | A versão 3.6.0 foi validada tecnicamente com suíte 214/214 e mock fiel à Responses API no navegador; falta executar a homologação com GPT-4.1 Mini real na instalação do proprietário após resolver eventuais conflitos cadastrais | Aceite comercial da 3.6.0 |
| Confirmação administrativa do 0800 326 0506 | O canal está inativo, sem `validado_em`, para não inventar atendimento; só deve ser ativado após confirmação da operação | Atendimento fora do território |
| Publicação dos prompts V3 | As duas versões estão em rascunho; a publicação exige revisão e ato explícito do administrador | Atendimento real com V3 |
| Link do banco de currículos e valores definitivos de desconto, parcelamento e cadência | Parâmetros parametrizáveis; nenhum valor definitivo foi inventado | Definição pela operação |

A homologação comercial real da 3.6.0 com IA real na instalação do proprietário é obrigatória antes de qualquer avanço. A Etapa 4 permanece proibida até aprovação explícita do proprietário.

## Limitações conhecidas

- As páginas Conversas, CRM e Follow-up continuam placeholders navegáveis; Inteligência e Laboratório estão implementados.
- O worker expira reservas e enfileira follow-up em simulação; não envia WhatsApp real nesta versão.
- O armazenamento de fotos é local (`storage/produtos` ou volume do Railway) e está preparado para migrar ao Supabase Storage; a integração ainda não foi feita.
- O login Supabase foi implementado no painel, mas nenhuma credencial real foi usada neste ambiente; a primeira homologação ainda precisa validar o projeto e o vínculo `auth_user_id`.
- Nenhuma credencial real foi configurada e nenhum serviço pago foi contratado. O custo do laboratório é estimado por tabela configurável, não é faturamento da OpenAI.
- O laboratório não cria efeitos comerciais e não substitui os fluxos da Etapa 4.

## Próxima etapa

**Etapa 4 — Fluxos Ton e Stone simulados:** apresentação da T3 Smart, objeções, fechamento condicionado e fluxo Stone completo. **Não iniciada; aguardando aprovação explícita da operação.**
