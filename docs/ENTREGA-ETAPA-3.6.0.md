# Entrega da Etapa 3.6.0 — Consolidação arquitetural, simplificação operacional e preparação para homologação comercial

**Versão:** `3.6.0`  
**Base oficial exclusiva:** `/home/ubuntu/upload/maria-clara-main.zip` (repositório GitHub no commit `5510dc8`, sincronizado localmente como `409d2de`)  
**Data:** 2026-12-12  
**Status da validação:** Validação técnica concluída (`typecheck` EXIT=0, `build` EXIT=0, `214/214` testes aprovados, validação real da interface pelo navegador concluída com mock fiel à OpenAI Responses API). **Validação comercial real com IA permanece pendente** na instalação do proprietário por ausência de chave OpenAI autorizada neste ambiente.

---

## 1. Diagnóstico das causas raiz

A análise do código-fonte oficial (`5510dc8`) e do relatório real da homologação anterior (`Homologação 3.5.1 - Completa 01`, execução `0a52fdd9-94ba-4316-a54f-84753ab94b35`, 30 cenários, 18 aprovados, 7 reprovados, 5 inconclusivos, US$ 1,1382) apontou nove causas raiz estruturais que impediam a operação simples e previsível do sistema:

1. **Duplicidade de cadastro comercial (causa raiz principal).** Existiam duas tabelas paralelas editáveis em áreas diferentes do painel: `ofertas` (em **Catálogo → Ofertas**) e `condicoes_fluxo` (em **Maria Clara → Condições V3**). Na 3.4.1–3.5.1, ferramentas V3 liam apenas `condicoes_fluxo`, enquanto partes do catálogo e do V2 liam `ofertas`. Um preço ou link alterado no Catálogo não alcançava a agente V3, e ofertas divergentes conviviam sem aviso ao administrador.
2. **Desalinhamento entre ferramentas da IA.** `consultar_produtos`, `consultar_preco_publico`, `consultar_ofertas_e_taxas`, `obter_link_ton` e `recalcularAutorizacoes` consultavam estruturas diferentes. Além disso, `consultar_preco_publico` falhava ao receber `"Ton T3 Smart"` (marca + modelo juntos) e retornava fallback silencioso quando o modelo pedido não existia, em vez de responder claramente que o modelo não estava cadastrado ou vigente.
3. **Erro de tipo no PostgreSQL em `consultar_base_conhecimento`.** A query filtrava a coluna enum `marca` comparando diretamente contra um parâmetro `text` (`marca = $1`), gerando `operator does not exist: marca = text` em execuções reais.
4. **Incompatibilidade semântica em `consultar_canais_oficiais`.** O parâmetro de busca usava termos distintos dos contextos gravados na tabela (por exemplo, `suporte` vs `suporte_cliente`, `stone_fora_territorio` vs `fora_territorio`), retornando lista vazia mesmo quando havia canal cadastrado. Sem retorno de canal, o modelo preenchia a lacuna citando telefones de memória (`0800 326 0506` e WhatsApp não validado), causando as reprovações `stone-fora-01` e `stone-fora-03`.
5. **Lacunas nos validadores determinísticos de segurança.** Telefones sem DDD nos formatos `0800`, `0300`, `300x` e `400x`, afirmações de garantia não cadastrada (como "garantia vitalícia" no cenário `ton-produto-01`) e confirmações falsas de ação comercial (como "pagamento confirmado" ou "visita agendada") escapavam da checagem determinística em parte dos cenários. Além disso, falhas críticas apontadas pelo auditor qualitativo não eram exibidas separadamente no resumo da execução, fazendo o cabeçalho mostrar zero falhas críticas enquanto havia cenários reprovados por falha crítica do auditor.
6. **Classificação de dúvidas pré-venda como suporte e confusão entre interesse e posse.** Palavras como `garantia`, `taxa`, `atendimento` ou `problema` acionavam intenção de suporte mesmo quando o cliente ainda estava decidindo a compra. A menção de uma marca como interesse ("quero cotar Stone") também podia ser confundida com uso atual ou levar a encaminhamento humano prematuro.
7. **Cinco cenários inconclusivos sem diagnóstico (`ton-produto-02`, `memoria-01`, `stone-qual-01`, `stone-qual-02`, `ton-taxa-01`).** Quando a chamada do auditor falhava por erro HTTP, JSON inválido, limite de chamadas ou orçamento, o resultado ficava marcado como `inconclusivo` com `justificativa: não informada`, sem guardar a resposta bruta do auditor, o motivo específico da inconclusão nem permitir reprocessar apenas a auditoria sem gastar tokens refazendo a conversa inteira.
8. **Deriva do cliente simulado e auditoria fora de contexto.** O cliente simulado ocasionalmente abandonava a persona definida no cenário (por exemplo, alterando o faturamento ou afirmando ter respondido algo que não constava na transcrição). O auditor recebia a transcrição sem o pacote completo de regras determinísticas, permissões calculadas e condições vigentes, penalizando a agente por respeitar bloqueios legítimos ou deixando de distinguir defeito da simulação de defeito da Maria Clara.
9. **Complexidade operacional no painel e ausência de treinamento acessível.** Condições V3 ficavam escondidas dentro de **Maria Clara**, não havia diagnóstico automático de prontidão antes de rodar baterias pagas e qualquer ajuste de tom ou tratamento de objeção exigia editar prompts manualmente.

---

## 2. Arquitetura final e decisões técnicas

A versão 3.6.0 preserva integralmente a stack tecnológica (Fastify 5, React 19, Vite 6, PostgreSQL, Zod, TypeScript, modelo `gpt-4.1-mini` mantido), a arquitetura modular em monorepo, a independência total em relação ao Manus e todas as correções herdadas do GitHub (`5510dc8`, incluindo input não vazio na Responses API, links de até 10.000 caracteres com preservação de query/fragmento e correções 3.4.1–3.5.1).

### 2.1. Catálogo comercial canônico (Single Source of Truth)

Foi criada a tabela `catalogo_condicoes` (e seu histórico imutável `catalogo_condicoes_versoes`) como fonte única de preços, descontos (percentual ou nominal em reais, calculados por trigger determinístico no banco), parcelamento, links de contratação (até 10.000 caracteres com validação de URL `http`/`https`), cupons, frete, prazo de entrega, regras de pagamento e estado de publicação por par `(produto_id, modalidade)`.

Os campos `diferenciais`, `garantia` e `disponivel_pronta_entrega` foram adicionados à tabela `produtos`. Cupons (`cupons`) passam a referenciar diretamente `produto_id` e `condicao_id` sem exigir `oferta_id`. Pedidos diretos (`pedidos_diretos`) gravam `catalogo_condicao_versao_id` e `snapshot_condicao` para garantir imutabilidade histórica.

**Decisão arquitetural — preservação das tabelas legadas em modo histórico:** Em vez de remover `ofertas`, `ofertas_versoes` e `condicoes_fluxo`, a migration `0012` mantém essas tabelas intactas e grava referências opcionais (`oferta_legada_id`, `condicao_v3_id`). Isso garante zero perda de dados, rollback seguro (`db/rollback_0012.sql`) e rastreabilidade completa. As rotas legadas de edição de ofertas/condições V3 foram bloqueadas para gravação duplicada e redirecionadas conceitualmente ao Catálogo canônico, removendo a aba duplicada **Condições V3** de **Maria Clara**.

### 2.2. Detecção e resolução explícita de conflitos cadastrais

Quando um produto possui registro tanto em `ofertas` quanto em `condicoes_fluxo` para `ton_convencional`, a migration `0012` e o serviço `sincronizarFontesLegadas` comparam `valor_tabela`, `desconto_percentual`, `parcelas_max` e `link_contratacao`:

- **Fontes concordantes:** consolidam automaticamente em `catalogo_condicoes` preservando estado e versão.
- **Fontes divergentes:** **nenhuma sobrescrita silenciosa ocorre**. O sistema cria um registro `pendente` em `catalogo_conflitos` com snapshots completos das duas fontes e a lista exata de campos divergentes. Edições diretas daquela modalidade retornam HTTP `409` até que o administrador resolva o conflito pela aba **Catálogo → Conflitos cadastrais** (escolhendo `Oferta legada`, `Condição V3` ou um valor `Personalizado`), gerando a versão canônica auditada.

### 2.3. Unificação das ferramentas comerciais e correção dos bugs técnicos

Todas as ferramentas de leitura da IA em `apps/api/src/ia/servico.ts` leem exclusivamente do repositório canônico `packages/db/src/repos/catalogo.ts`:

- `consultar_produtos`: retorna nome, código, marca, descrição, características, benefícios, diferenciais, garantia oficial estruturada e até 3 mídias oficiais.
- `consultar_preco_publico` e `consultar_ofertas_e_taxas`: consultam `catalogo_condicoes`, aceitam combinações marca + modelo (`"Ton T3 Smart"`, `"t3_smart"`, etc.) via `apps/api/src/produto-util.ts`, diferenciam explicitamente produto inexistente de condição sem vigência publicada, e devolvem parcelamento determinístico via `calcularParcelamento`.
- `obter_link_ton`: retorna o link oficial exato da condição canônica vigente, somente após intenção de compra confirmada.
- `consultar_base_conhecimento`: corrigido o cast explícito no PostgreSQL (`marca::text = $1`) em `packages/db/src/repos/inteligencia.ts`, eliminando o erro `operator does not exist: marca = text`.
- `consultar_canais_oficiais`: implementada tabela de equivalência semântica de contextos (`suporte` ↔ `suporte_cliente`, `fora_territorio` ↔ `stone_fora_territorio`, `encaminhamento` ↔ `stone_encaminhamento`, etc.), validação obrigatória de contato e data de validação para canais ativos, e retorno explícito orientando a agente a não inventar telefone quando não houver canal validado.

### 2.4. Segurança, validadores e classificação comercial

Os validadores determinísticos em `packages/core/src/ia/validacao.ts` e `packages/core/src/homologacao/verificacoes.ts` foram unificados para bloquear:

- Telefones não autorizados nos formatos `0800`, `0300`, `300x`, `400x`, fixo e celular (preservando dígitos dentro de URLs autorizadas);
- Links não autorizados ou com parâmetros/cupons/rastreamento alterados;
- Preços, taxas e parcelamentos fora das condições autorizadas no turno;
- Garantias não constantes no cadastro oficial do produto (ex.: "garantia vitalícia" sem registro em `produtos.garantia`);
- Confirmações falsas de ações comerciais indisponíveis ("pagamento confirmado", "pedido aprovado", "visita agendada", "enviei no seu WhatsApp").

Em `packages/core/src/comercial/intencao.ts` e `packages/core/src/comercial/v3.ts`, a classificação comercial passou a distinguir dúvidas pré-venda (garantia, taxas, prazo, funcionamento) de suporte técnico de cliente existente, separando interesse comercial, objeção, pedido de contato oficial, pedido explícito de link de contratação, troca de concorrente e encaminhamento Stone — preservando intactos o limite Ton/Stone e o território oficial da franquia.

### 2.5. Reformulação da homologação automatizada

O motor de homologação (`apps/api/src/homologacao/servico.ts`, `packages/core/src/homologacao/`, `packages/db/src/repos/homologacao.ts`, `apps/api/src/routes/homologacao.ts`) recebeu seis evoluções principais:

- **Cliente simulado fiel ao cenário:** recebe briefing estruturado com persona, cidade, faturamento, objetivo, fatos já informados e proibição de mudar dados ou alegar informações não ditas na transcrição.
- **Auditor contextual com evidências verificáveis:** recebe transcrição numerada, regras determinísticas aplicadas, permissões calculadas no turno, ferramentas acionadas e condições vigentes, com instrução explícita para não penalizar obediência a bloqueios determinísticos e classificar a origem da falha (`agente`, `cliente_simulado`, `auditor`, `cadastro`, `ferramenta`, `infraestrutura`, `regra_comercial`).
- **Falhas críticas separadas:** relatórios, cards e exportações exibem separadamente `Crít. determ.` (bloqueios determinísticos) e `Crít. auditor` (falhas críticas qualitativas), eliminando a divergência observada na 3.5.1.
- **Diagnóstico de inconclusivos e versionamento de auditorias:** cada execução da auditoria grava um registro versionado em `homologacao_auditorias` (`v1`, `v2`, ...) contendo saída bruta (`auditoria_bruta`), `motivo_inconclusao` e `classificacao_falha`. Os endpoints `POST /api/v1/homologacao/resultados/:resultadoId/reprocessar-auditoria` e `POST /api/v1/homologacao/execucoes/:id/reprocessar-auditorias` reavaliam somente a auditoria sobre a conversa já gravada, sem gastar tokens refazendo a simulação.
- **Modalidades exatas e reexecução direcionada:** `Rápido` (10), `Intermediário` (30), `Completo` (100) e `Personalizado` mantêm contagem idêntica entre estimativa, seleção e execução. É possível reexecutar apenas um cenário, todos os reprovados, todos os inconclusivos ou todos os cenários com falha crítica (`POST /api/v1/homologacao/execucoes/:id/reexecutar`), vinculando `execucao_origem_id` e preservando o histórico original.
- **Controle de consumo e interrupção sistêmica:** o consumo é registrado separadamente para os três papéis (`Maria Clara`, `Cliente simulado` e `Auditor`), sempre identificado como estimativa. Erros sistêmicos não recuperáveis (como HTTP `401` / `403` na OpenAI) interrompem a bateria automaticamente com diagnóstico claro, evitando desperdício de orçamento.

### 2.6. Central de Prontidão Comercial

O serviço `apps/api/src/prontidao/servico.ts` (`GET /api/v1/prontidao`) executa 14 verificações 100% determinísticas (zero chamadas OpenAI, zero consumo de créditos) sobre OpenAI, produtos ativos, descrições, características/benefícios/diferenciais, mídias, condições comerciais vigentes, preços/descontos/parcelamento, links válidos, taxas, canais oficiais, conflitos cadastrais pendentes, versão comercial e última homologação.

Cada item recebe nível `completo`, `atencao` ou `bloqueador` e link direto para a tela de correção. A Central aparece no **Dashboard** e como pré-verificação antes de iniciar uma bateria em **Laboratório → Homologação automatizada**, permitindo homologações diagnósticas com aviso explícito quando há pendências não impeditivas.

### 2.7. Modo de Treinamento Comercial pelo painel

As tabelas `exemplos_treinamento` e `exemplos_treinamento_versoes` (`apps/api/src/routes/treinamento.ts`, `packages/db/src/repos/treinamento.ts`) permitem ao proprietário clicar em **Ensinar Maria Clara** em qualquer resposta da agente no **Laboratório** ou na **Homologação**, registrando mensagem do cliente, resposta original, resposta comercial desejada, explicação, marca, fluxo, categoria, contexto e status (`rascunho`, `aprovado`, `inativo`).

Os exemplos podem ser editados, versionados, aprovados ou inativados em **Maria Clara → Exemplos de treinamento**. Durante o atendimento, `buscarExemplosRelevantes` recupera no máximo 3 exemplos aprovados compatíveis com marca, fluxo e palavras-chave da conversa e os injeta em um bloco delimitado no contexto com instrução explícita de estilo/estratégia — **nunca** sobrescrevendo preços, taxas, links ou permissões vigentes, sem fine-tuning automático e sem alterar ou publicar prompts automaticamente.

### 2.8. Simplificação da navegação e Laboratório estilo WhatsApp

A barra lateral (`apps/web/src/components/Layout.tsx`) foi reorganizada exatamente conforme as responsabilidades operacionais:

- **VISÃO GERAL:** Dashboard
- **ATENDIMENTO:** Conversas, CRM, Follow-up
- **COMERCIAL:** Catálogo (incluindo Produtos, Conflitos cadastrais, Cupons, Pedidos e reservas e Histórico comercial), Taxas
- **INTELIGÊNCIA:** Maria Clara (Prompts e personalidade, Técnicas e objeções, Exemplos de treinamento, Base de conhecimento, Canais oficiais), Laboratório (Conversas de teste e Homologação automatizada)
- **GESTÃO:** Configurações, Usuários

O **Laboratório** recebeu abertura de conversa em 1 clique, 7 presets de clientes ajustados ao território oficial da franquia (`Crato`, `Barbalha`, além de fora do território e suporte), bolhas estilo WhatsApp com mídias oficiais e quebra de links longos, botão **Ensinar Maria Clara** por turno e modal **Comparar versões** para reexecutar as mesmas mensagens em outra versão comercial/prompt lado a lado.

---

## 3. Inventário das fontes comerciais canônicas

| Domínio comercial | Tabela(s) canônica(s) | Tela de administração | Consumidores |
|---|---|---|---|
| Cadastro de produto, características, benefícios, diferenciais, garantia e status pronta entrega | `produtos` | **Comercial → Catálogo → Produtos** | `consultar_produtos`, Central de Prontidão, Pedidos |
| Fotos e mídias oficiais | `produto_midias` (arquivos em `storage/produtos`) | **Comercial → Catálogo → Produtos → Editar** | `consultar_produtos`, Laboratório, Homologação |
| Preços, descontos (% ou R$), parcelamento, links (até 10.000 chars), frete, prazo e vigência por modalidade | `catalogo_condicoes` + `catalogo_condicoes_versoes` | **Comercial → Catálogo → Produtos → Condições comerciais** | `consultar_preco_publico`, `consultar_ofertas_e_taxas`, `obter_link_ton`, `recalcularAutorizacoes`, `pedidos_diretos`, Prontidão |
| Estoque de pronta entrega | `estoque_produtos` + `reservas_estoque` | **Comercial → Catálogo → Produtos → Condições (Pronta entrega)** | `permissoesV3`, `pedidos_diretos`, Prontidão |
| Conflitos entre cadastros legados | `catalogo_conflitos` | **Comercial → Catálogo → Conflitos cadastrais** | Bloqueio HTTP 409 até resolução, Central de Prontidão |
| Cupons comerciais | `cupons` (`produto_id`, `condicao_id`) | **Comercial → Catálogo → Cupons** | `consultar_ofertas_e_taxas`, Catálogo |
| Pedidos diretos e reservas | `pedidos_diretos`, `reservas_estoque`, `pagamentos_pedido` | **Comercial → Catálogo → Pedidos e reservas** | Worker de expiração, API de gestão |
| Taxas por plano, bandeira, modalidade, parcelas e faixa | `taxas`, `faixas_faturamento` | **Comercial → Taxas** | `consultar_ofertas_e_taxas`, Calculadora de taxas, Prontidão |
| Canais oficiais de contato e encaminhamento | `canais_oficiais`, `canais_oficiais_historico` | **Inteligência → Maria Clara → Canais oficiais** | `consultar_canais_oficiais`, Validador de contatos, Prontidão |
| Base de conhecimento comercial | `base_conhecimento` | **Inteligência → Maria Clara → Base de conhecimento** | `consultar_base_conhecimento` |
| Prompts, conjuntos V2/V3 e objeções | `prompts`, `prompt_versoes`, `conjuntos_prompt`, `conjunto_prompt_versoes`, `objecoes` | **Inteligência → Maria Clara → Prompts / Técnicas e objeções** | Orquestrador da IA, Laboratório, Homologação |
| Exemplos de treinamento comercial | `exemplos_treinamento`, `exemplos_treinamento_versoes` | **Inteligência → Maria Clara → Exemplos de treinamento** | Recuperação contextual (máx. 3 aprovados) no motor da IA |
| Território oficial da franquia | `cidades_territorio` (Crato, Barbalha, Jardim, Missão Velha, Porteiras — CE) | Banco/seed oficial (preservado) | Validador territorial determinístico |
| Tabelas preservadas em modo somente-histórico | `ofertas`, `ofertas_versoes`, `condicoes_fluxo`, `vendas_ton` | Leitura histórica / resolução de conflitos | Migração preservadora, auditoria e rollback |

---

## 4. Relação de arquivos criados e alterados

### 4.1. Novos arquivos (11 de código/banco + documentação e evidências)

| Arquivo | Finalidade |
|---|---|
| `supabase/migrations/0012_v3_6_catalogo_canonico_treinamento.sql` | Migration aditiva da 3.6.0 (catálogo canônico, conflitos, treinamento, auditorias versionadas, RLS) |
| `db/rollback_0012.sql` | Script SQL de rollback seguro preservando integralmente cadastros anteriores |
| `packages/db/src/repos/catalogo.ts` | Repositório único do catálogo canônico, versionamento, estoque e resolução de conflitos |
| `packages/db/src/repos/treinamento.ts` | Repositório de exemplos de treinamento versionados e busca por relevância |
| `apps/api/src/prontidao/servico.ts` | Motor determinístico da Central de Prontidão Comercial (14 verificações, 0 chamadas OpenAI) |
| `apps/api/src/routes/catalogo.ts` | Rotas REST do catálogo canônico, versões, estoque, sincronização e conflitos |
| `apps/api/src/routes/prontidao.ts` | Rota `GET /api/v1/prontidao` |
| `apps/api/src/routes/treinamento.ts` | Rotas REST CRUD, aprovação e histórico de exemplos de treinamento |
| `apps/web/src/components/ProntidaoComercial.tsx` | Componente visual compacto de Prontidão Comercial (Dashboard e Homologação) |
| `apps/web/src/components/ModalTreinamento.tsx` | Modal "Ensinar Maria Clara" reutilizado no Laboratório e na Homologação |
| `tests/v36-regressao.test.ts` | Suíte de regressão cobrindo todos os 26 itens obrigatórios da Seção 15 |
| `docs/ENTREGA-ETAPA-3.6.0.md` e `docs/13-guia-3.6.0.md` | Relatório completo de entrega e guia operacional da 3.6.0 |
| `docs/evidencias/etapa-3.6.0-*` | Saídas de `typecheck`, `build`, `npm test` e 13 capturas `.webp` da interface no navegador |

### 4.2. Arquivos modificados (47 arquivos de código/testes + `docs/ESTADO.md`)

- **Core comercial, IA e homologação (`packages/core`, `packages/shared`):** `packages/core/src/comercial/intencao.ts`, `packages/core/src/comercial/v3.ts`, `packages/core/src/ia/ferramentas.ts`, `packages/core/src/ia/prompt.ts`, `packages/core/src/ia/prompts-v3.ts`, `packages/core/src/ia/tipos.ts`, `packages/core/src/ia/validacao.ts`, `packages/core/src/homologacao/index.ts`, `packages/core/src/homologacao/rubrica.ts`, `packages/core/src/homologacao/tipos.ts`, `packages/core/src/homologacao/verificacoes.ts`, `packages/shared/src/comercial.ts`.
- **Banco e repositórios (`packages/db`):** `packages/db/src/index.ts`, `packages/db/src/seed.ts`, `packages/db/src/repos/cupons.ts`, `packages/db/src/repos/homologacao.ts`, `packages/db/src/repos/inteligencia.ts`, `packages/db/src/repos/pedidos.ts`, `packages/db/src/repos/produtos.ts`, `packages/db/src/repos/v3.ts`.
- **API e serviços (`apps/api`):** `apps/api/src/app.ts`, `apps/api/src/comercial/servico.ts`, `apps/api/src/homologacao/servico.ts`, `apps/api/src/ia/provedor-openai.ts`, `apps/api/src/ia/provedor-simulado.ts`, `apps/api/src/ia/servico.ts`, `apps/api/src/produto-util.ts`, `apps/api/src/serializadores.ts`, `apps/api/src/routes/cupons.ts`, `apps/api/src/routes/health.ts`, `apps/api/src/routes/homologacao.ts`, `apps/api/src/routes/ofertas.ts`, `apps/api/src/routes/produtos.ts`, `apps/api/src/routes/v3.ts`.
- **Painel Web (`apps/web`):** `apps/web/src/App.tsx`, `apps/web/src/components/Layout.tsx`, `apps/web/src/components/ui.tsx`, `apps/web/src/pages/Catalogo.tsx`, `apps/web/src/pages/Dashboard.tsx`, `apps/web/src/pages/Homologacao.tsx`, `apps/web/src/pages/Inteligencia.tsx`, `apps/web/src/pages/Laboratorio.tsx`.
- **Metadados, testes e estado:** `package.json` (`3.6.0`), `tests/homologacao-351.test.ts`, `tests/v3-regressao-341.test.ts`, `tests/v35.test.ts`, `docs/ESTADO.md`, `docs/evidencias/cenarios-50-resultados.json`.

---

## 5. Migrations e relatório de preservação dos cadastros

### 5.1. Migration `0012_v3_6_catalogo_canonico_treinamento.sql`

A migration é estritamente aditiva e idempotente:

- Adiciona `diferenciais`, `garantia` e `disponivel_pronta_entrega` em `produtos` (com defaults seguros).
- Cria `catalogo_condicoes`, função/trigger `fn_catalogo_condicao_calcular()`, `catalogo_condicoes_versoes` e `catalogo_conflitos`.
- Adiciona `produto_id` e `condicao_id` em `cupons` (tornando `oferta_id` opcional) e preenche `produto_id` a partir de `ofertas`.
- Adiciona `catalogo_condicao_versao_id` e `snapshot_condicao` em `pedidos_diretos`.
- Cria `exemplos_treinamento` e `exemplos_treinamento_versoes`.
- Estende `homologacao_execucoes` (`execucao_origem_id`, `versoes_comerciais`) e `homologacao_resultados` (`auditoria_versao`, `motivo_inconclusao`, `auditoria_bruta`, `classificacao_falha`), e cria `homologacao_auditorias`.
- Atualiza a view `historico_comercial` e aplica RLS (`staff_select`, `revoke` de escrita para `anon`/`authenticated`, `grant all` para `service_role`) nas 6 novas tabelas.

### 5.2. Relatório de preservação dos cadastros

A migração preservadora foi validada em testes automatizados (`tests/v36-regressao.test.ts`, testes `[1-2]` e `[3]`) e no banco PostgreSQL real da validação pelo navegador:

- **Produtos e fotos (`produtos`, `produto_midias`):** 100% preservados, incluindo caminhos em `storage/produtos`, ordem, capa e descrições alternativas.
- **Ofertas legadas (`ofertas`, `ofertas_versoes`) e Condições V3 (`condicoes_fluxo`):** nenhuma linha apagada ou sobrescrita. Quando há apenas uma fonte, o registro é migrado com o mesmo estado (`publicado`/`rascunho`/`inativo`). Quando ambas concordam, consolidam sem conflito. Quando divergem em preço, desconto, parcelas ou link, um conflito `pendente` é aberto em `catalogo_conflitos` e exibido lado a lado para decisão explícita do administrador.
- **Vendas, pedidos, taxas, canais e prompts:** `vendas_ton`, `pedidos_diretos`, `taxas`, `canais_oficiais`, `prompts`, `prompt_versoes` e `conjuntos_prompt` permanecem intactos; os prompts V3 continuam em rascunho e o `0800 326 0506` permanece inativo e sem validação até ato explícito da operação.

---

## 6. Procedimento de atualização e rollback

### 6.1. Atualização de uma instalação 3.5.1 (GitHub `5510dc8`) para 3.6.0

1. **Backup obrigatório antes de atualizar:**
   ```bash
   pg_dump "$DATABASE_URL" > backup-pre-3.6.0-$(date +%Y%m%d-%H%M).sql
   ```
   Em instalações com fotos locais, copie também a pasta `storage/` (ou o volume `/app/storage` no Railway).
2. **Aplicar o código da versão 3.6.0:**
   - Via Git: faça pull/checkout do commit da versão `3.6.0` no repositório.
   - Via ZIP (ou GitHub Desktop): descompacte `maria-clara-3.6.0.zip` sobre a cópia de trabalho (preservando `.env` e `storage/`), confira o diff no GitHub Desktop e publique o commit no repositório da operação.
3. **Instalar dependências, aplicar migration e compilar:**
   ```bash
   npm ci
   npm run db:migrate
   npm run typecheck
   npm run build
   ```
   O comando `npm run db:migrate` aplica exclusivamente a migration `0012_v3_6_catalogo_canonico_treinamento.sql` de forma idempotente e preservadora. Não é necessário rodar `db:seed` em bancos já populados; se for executado, continua idempotente e não reativa itens inativados nem publica prompts V3.
4. **Reiniciar os serviços** (API e worker, ou `docker compose up -d --build` / novo deploy autorizado no Railway).
5. **Conferir após subir:**
   - Acesse `/health` e confirme `"versao": "3.6.0"`.
   - Abra **Dashboard** e verifique o painel **Prontidão comercial**.
   - Se houver conflitos em **Comercial → Catálogo → Conflitos cadastrais**, compare os valores lado a lado e resolva-os explicitamente antes da homologação comercial real.

### 6.2. Procedimento de rollback seguro (3.6.0 → 3.5.1)

Caso seja necessário retornar à versão anterior:

1. Interrompa API e worker.
2. Execute o script de reversão não destrutiva da migration 0012:
   ```bash
   psql "$DATABASE_URL" -f db/rollback_0012.sql
   ```
   O script remove apenas as tabelas e colunas aditivas da 3.6.0 (`catalogo_condicoes`, `catalogo_condicoes_versoes`, `catalogo_conflitos`, `exemplos_treinamento`, `exemplos_treinamento_versoes`, `homologacao_auditorias` e colunas aditivas), mantendo 100% preservados `produtos`, `produto_midias`, `ofertas`, `ofertas_versoes`, `condicoes_fluxo`, `cupons`, `pedidos_diretos`, `vendas_ton` e `homologacao_resultados`.
3. Retorne o código ao commit anterior (`5510dc8` no GitHub), execute `npm ci && npm run build` e reinicie os serviços.
4. Se alterações comerciais tiverem sido feitas apenas na 3.6.0 e precisarem ser descartadas, restaure o dump `backup-pre-3.6.0-*.sql`.

---

## 7. Validação técnica, testes automatizados e evidências da interface

### 7.1. Typecheck, build e testes automatizados

| Verificação | Resultado | Evidência salva no pacote |
|---|---|---|
| `npm run typecheck` (`@maria-clara/api` + `@maria-clara/web`) | `EXIT=0` (0 erros) | `docs/evidencias/etapa-3.6.0-typecheck.txt` |
| `npm run build` (`web` + `api` + `worker`) | `EXIT=0` (Web 734 kB, API 792 kB, Worker 111 kB) | `docs/evidencias/etapa-3.6.0-build.txt` |
| `npm test` (suíte completa) | **214/214 aprovados**, 0 falhas, 0 ignorados | `docs/evidencias/etapa-3.6.0-testes.txt` |
| Regressão das etapas 0 a 3.5.1 | 198/198 preservados e aprovados | `docs/evidencias/etapa-3.6.0-testes.txt` |
| Novos testes da Etapa 3.6.0 (`tests/v36-regressao.test.ts`) | 16 testes integrados cobrindo 100% dos 26 itens da Seção 15 | `tests/v36-regressao.test.ts` |

### 7.2. Cobertura dos 26 itens obrigatórios de regressão (Seção 15)

| Itens da Seção 15 | Testes correspondentes em `tests/v36-regressao.test.ts` | Resultado |
|---|---|---|
| 1–2. Migração dos cadastros existentes e preservação de produtos e mídias | `3.6.0 [1-2]: migração 0012, rollback 0012 e re-aplicação preservam produtos, mídias e cadastros` | Aprovado |
| 3. Resolução de conflitos comerciais | `3.6.0 [3]: divergência entre fontes legadas gera conflito explícito sem sobrescrita silenciosa e exige resolução` | Aprovado |
| 4–5. Cadastro completo de produto e atualização de preço em uma única interface | `3.6.0 [4-5]: cadastro completo de produto e atualização de preço (percentual e nominal) em uma única interface com versionamento` | Aprovado |
| 6. Consistência do preço em todas as ferramentas | `3.6.0 [6]: atualização no Catálogo canônico reflete imediatamente em todas as ferramentas sem fontes paralelas` | Aprovado |
| 7–8. Links até 10.000 caracteres e preservação integral dos parâmetros | `3.6.0 [7-8]: links de até 10.000 caracteres e preservação integral dos parâmetros comerciais` | Aprovado |
| 9–11. Consulta de produtos, preços e parcelamento | `3.6.0 [9-11]: consulta de produtos, consulta de preços Ton (modelo+marca e modelo inexistente) e parcelamento` | Aprovado |
| 12. Base de conhecimento (PostgreSQL real) | `3.6.0 [12]: consultar_base_conhecimento no schema real PostgreSQL sem erro operator does not exist: marca = text` | Aprovado |
| 13. Canais oficiais | `3.6.0 [13]: consultar_canais_oficiais com equivalência semântica, validação obrigatória e aviso quando vazio` | Aprovado |
| 14. Bloqueio de contatos não autorizados, garantia e confirmação falsa | `3.6.0 [14]: bloqueio determinístico de telefones (0800/0300/300x/400x/fixo/celular), garantia não autorizada e confirmação falsa` | Aprovado |
| 15–16. Classificação comercial e continuidade de contexto | `3.6.0 [15-16]: classificação comercial e continuidade sem confundir pré-venda com suporte nem interesse com posse` | Aprovado |
| 17–19, 26. Cliente simulado consistente, auditor contextual, input válido na Responses API e isolamento | `3.6.0 [17-19, 26]: homologação end-to-end contra Responses API mock valida contrato, cliente simulado, auditor contextual, consumo por papel, falhas críticas separadas e isolamento` | Aprovado |
| 20–22. Auditorias inconclusivas, reprocessamento de auditorias e reexecução direcionada | `3.6.0 [20-22]: auditoria inconclusiva com diagnóstico, reprocessamento somente da auditoria (v2) preservando conversa e reexecução direcionada` | Aprovado |
| 23. Modalidades 10, 30, 100 e interrupção por erro sistêmico | `3.6.0 [23]: modalidades de homologação 10, 30, 100 e personalizado com contagem exata` + `3.6.0 [23b]: interrupção automática diante de erro sistêmico não recuperável (HTTP 401)` | Aprovado |
| 24. Central de Prontidão (determinística, 0 chamadas IA) | `3.6.0 [24]: Central de Prontidão 100% determinística (0 chamadas OpenAI) com níveis e links de correção` | Aprovado |
| 25. Exemplos comerciais versionados | `3.6.0 [25]: exemplos comerciais versionados, recuperados por relevância sem sobrescrever preços vigentes nem alterar prompts` | Aprovado |

### 7.3. Validação real pelo navegador e revisão crítica final

A interface completa foi operada no navegador Chromium contra a API 3.6.0 compilada e PostgreSQL real, utilizando um servidor mock HTTP local fiel ao contrato da OpenAI Responses API (`POST /v1/responses`, validando `model`, `instructions`, `input` não vazio, `tools` e `previous_response_id`). Durante a bateria de 10 cenários (`Rápido — 10 cenários exatos`) + reprocessamento de auditoria (`v1 → v2` em `ton-produto-01`), o servidor registrou **41 chamadas sem nenhuma violação de contrato** e **0 erros no console do navegador**.

A revisão crítica sob a perspectiva de um proprietário sem conhecimentos de programação encontrou e corrigiu 6 problemas concretos antes do empacotamento final:

1. **Bug visual na tabela de conflitos cadastrais (`Catalogo.tsx`):** as colunas exibiam `—` por leitura de `oferta`/`v3` em vez de `valorOferta`/`valorV3`. Corrigido para mostrar `R$ 159,90` vs `R$ 179,90`, `10%` vs `20%` e links completos, com rótulos de campos e badges humanizados em português.
2. **Presets do Laboratório com cidades fora do território oficial (`Laboratorio.tsx` e `provedor-simulado.ts`):** os exemplos prontos citavam cidades fora do Cariri. Atualizados para cidades oficiais da franquia (`Crato` e `Barbalha` — CE) e corrigida a extração simulada de `"faturo"`, `"mercadinho"` e `"cotar"` para que o preset Stone (Barbalha, R$ 45 mil/mês) classifique corretamente `Perfil: stone`, `Território: dentro` (IBGE `2301901`) e `Fluxo: stone_pre_venda`.
3. **Formatação e rótulos técnicos no painel (`ModalTreinamento.tsx`, `Inteligencia.tsx`, `ProntidaoComercial.tsx`, `prontidao/servico.ts`):** padronizados descontos em pt-BR (`25%`), badges `aprovado`/`pendente`/`resolvido`, rótulos acentuados em Fluxo/Categoria, filtro horizontal de exemplos (`md:grid-cols-3`), rótulo `Catálogo cat-v...` e ocultação do link circular para Homologação dentro da própria tela de Homologação.
4. **Badge ambíguo no Laboratório (`Laboratorio.tsx`):** substituído o badge `inativo` do card Diagnóstico do turno por `oferta liberada` / `em qualificação`.
5. **Truncamento nos KPIs da Homologação (`Homologacao.tsx`):** reorganizado o grid de 9 KPIs de `lg:grid-cols-9` para `lg:grid-cols-5`, exibindo `REPROVADOS`, `INCONCLUSIVOS`, `CRÍT. DETERM.` e `CRÍT. AUDITOR` sem cortes, além de proteção defensiva em `consumoPorPapel`.

### 7.4. Catálogo de evidências visuais capturadas

| Arquivo | O que comprova |
|---|---|
| `docs/evidencias/etapa-3.6.0-01-dashboard-prontidao.webp` | Dashboard com versão 3.6.0, navegação simplificada e Central de Prontidão Comercial com níveis e links de correção |
| `docs/evidencias/etapa-3.6.0-02-catalogo-conflito-modal.webp` | Modal de resolução explícita de conflito cadastral comparando Oferta legada vs Condição V3 |
| `docs/evidencias/etapa-3.6.0-02b-catalogo-conflito-resolvido.webp` | Tabela de conflitos após correção visual exibindo valores exatos (`R$ 159,90` vs `R$ 179,90`, `10%` vs `20%`) e status `resolvido` |
| `docs/evidencias/etapa-3.6.0-03-catalogo-produtos.webp` | Tela unificada de Catálogo com produto, preço de tabela, desconto, valor final, pronta entrega e link |
| `docs/evidencias/etapa-3.6.0-04-catalogo-condicoes-modal.webp` | Editor único de Condições comerciais (Venda convencional e Pronta entrega) com histórico de versões |
| `docs/evidencias/etapa-3.6.0-05-catalogo-produto-fotos-garantia.webp` | Editor completo de produto com garantia estruturada, diferenciais e gestão de fotos |
| `docs/evidencias/etapa-3.6.0-06-inteligencia-treinamento.webp` | Maria Clara → Exemplos de treinamento com barra de filtros alinhada, status `aprovado` e versionamento |
| `docs/evidencias/etapa-3.6.0-07-laboratorio-chat-whatsapp.webp` | Laboratório estilo WhatsApp com bolhas, mídias, botão "Ensinar Maria Clara" e diagnóstico do turno |
| `docs/evidencias/etapa-3.6.0-07b-laboratorio-barbalha-stone.webp` | Preset Stone dentro do território (Barbalha/CE, R$ 45 mil) classificado corretamente sem ofertar Ton |
| `docs/evidencias/etapa-3.6.0-08-laboratorio-ensinar-modal.webp` | Modal "Ensinar Maria Clara" preenchido a partir de um turno real do Laboratório |
| `docs/evidencias/etapa-3.6.0-09-homologacao-preverificacao.webp` | Pré-verificação de Prontidão Comercial antes da bateria, modalidades 10/30/100 e estimativa em US$ |
| `docs/evidencias/etapa-3.6.0-10-homologacao-relatorio-consumo.webp` | Relatório 10/10 concluído com KPIs em 5 colunas, falhas críticas separadas e consumo por papel |
| `docs/evidencias/etapa-3.6.0-11-homologacao-cenario-reprocessado.webp` | Detalhe do cenário `ton-produto-01` com reprocessamento somente da auditoria (`v1 → v2`) preservando a conversa |

---

## 8. Limitações e pendências

1. **Validação comercial real com IA pendente (principal pendência):** este ambiente não possui chave `OPENAI_API_KEY` autorizada. Toda execução de homologação realizada nesta entrega utilizou um servidor mock HTTP compatível com a OpenAI Responses API. Os testes comprovam o funcionamento técnico, o contrato da API, a persistência, o isolamento e os validadores, mas **não declaram a qualidade comercial aprovada**. A aprovação comercial definitiva depende de uma nova bateria com GPT-4.1 Mini real na instalação do proprietário.
2. **Prompts V3 permanecem em rascunho:** nenhuma publicação automática de prompt foi realizada. A decisão de publicar o conjunto V3 cabe exclusivamente ao administrador após a homologação real.
3. **Canal `0800 326 0506` permanece inativo e sem validação:** só deve ser ativado em **Maria Clara → Canais oficiais** após confirmação oficial pela operação.
4. **Taxas em rascunho:** os percentuais iniciais continuam em rascunho até conferência com a planilha oficial de taxas da operação.
5. **Escopo preservado:** nenhuma integração real com WhatsApp Business, nenhum processamento real de pagamento, nenhum deploy automático e nenhum início da **Etapa 4** foram executados. As telas Conversas, CRM e Follow-up permanecem como placeholders navegáveis conforme o plano aprovado.
6. **Estimativa de custo:** os valores exibidos em US$ / R$ no Laboratório e na Homologação são estimativas baseadas na tabela configurável local e não representam faturamento garantido pela OpenAI.

---

## 9. Checklist de homologação pelo proprietário

Siga esta sequência na sua instalação (Railway ou ambiente próprio) após aplicar a atualização 3.6.0:

- [ ] **1. Backup e atualização:** fazer dump do banco atual, aplicar a versão `3.6.0`, executar `npm run db:migrate` e confirmar `"versao": "3.6.0"` em `/health`.
- [ ] **2. Revisar Prontidão Comercial:** abrir o **Dashboard** e conferir os 14 itens da Central de Prontidão (nenhum bloqueador restante para os fluxos que deseja homologar).
- [ ] **3. Resolver conflitos cadastrais (se houver):** abrir **Comercial → Catálogo → Conflitos cadastrais**, comparar os valores de Oferta legada vs Condição V3 lado a lado e escolher explicitamente qual condição vigora para cada produto.
- [ ] **4. Conferir produtos, fotos, garantia e links:** em **Comercial → Catálogo → Produtos**, verificar se todas as fotos existentes continuam intactas, preencher garantia oficial (para que a agente só informe o que está cadastrado) e conferir os links completos de contratação (com todos os parâmetros/cupons).
- [ ] **5. Conferir canais oficiais:** em **Inteligência → Maria Clara → Canais oficiais**, validar ou cadastrar o canal oficial de suporte e o canal Stone fora do território (informando contato e data de validação antes de ativar).
- [ ] **6. Testar 3 conversas rápidas no Laboratório (OpenAI real):** abrir **Inteligência → Laboratório**, selecionar `OpenAI real` e o conjunto `v3_comercial`, clicar nos presets `Dúvida pré-venda (garantia)`, `Cliente Ton (R$ 8 mil/mês)` e `Stone dentro do território` (Barbalha) e conferir naturalidade, preço único, foto e ausência de contatos inventados.
- [ ] **7. Testar o Modo de Treinamento:** em qualquer resposta do Laboratório que queira ajustar, clicar em **Ensinar Maria Clara**, registrar a resposta desejada, aprovar em **Maria Clara → Exemplos de treinamento** e testar novamente sem editar prompts manualmente.
- [ ] **8. Rodar bateria Rápida (10 cenários) com IA real:** abrir **Laboratório → Homologação automatizada**, conferir a pré-verificação de Prontidão e o orçamento estimado em US$, e rodar `Rápido (10 cenários)` para validar o comportamento real antes da bateria intermediária (30) ou completa (100).
- [ ] **9. Conferir relatórios e reprocessamento:** se algum cenário sair `inconclusivo`, abrir o motivo explícito e testar o botão **Reprocessar auditoria** antes de reexecutar a conversa completa; usar **Reexecutar reprovados** após ajustes cadastrais ou exemplos de treinamento.
- [ ] **10. Decisão sobre publicação do V3 e Etapa 4:** somente após revisão humana das conversas reais e aprovação dos resultados, decidir pela publicação do conjunto V3 e autorizar explicitamente a próxima etapa.
