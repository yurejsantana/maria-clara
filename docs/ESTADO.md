# Estado do projeto

Atualizado em: 2026-12-09

## Fase atual

**Etapa 3.3 — autonomia conversacional e informação geral.** A homologação real da Etapa 3.2 mostrou comportamento burocrático, bloqueio indevido de informação geral e encaminhamento humano por falta de faturamento. O backend passou a separar controle comercial determinístico de autonomia conversacional, com quatro níveis de permissão, catálogo informativo antes da classificação, qualificação flexível, validador com menos falsos positivos e registro de respostas rejeitadas. Os prompts V2 foram preservados. A Etapa 4 não foi iniciada. O guia de homologação está em `docs/12-guia-implantacao.md`.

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
| Homologação real da Etapa 3.3 pelo proprietário | A autonomia conversacional foi validada por testes adversariais e modo simulado; falta repetir “quero uma máquina” / “ainda não sei meu faturamento” com GPT-5.2/GPT-4.1 Mini no Railway | Aceite da etapa |
| Link do banco de currículos e valores definitivos de desconto, parcelamento e cadência | Parâmetros parametrizáveis; nenhum valor definitivo foi inventado | Definição pela operação |

A homologação real da 3.3 é necessária antes de qualquer avanço. A Etapa 4 permanece proibida até aprovação explícita do proprietário.

## Limitações conhecidas

- As páginas Conversas, CRM e Follow-up continuam placeholders navegáveis; Inteligência e Laboratório estão implementados.
- O worker apenas verifica a conexão com o banco; a fila entra com os fluxos.
- O armazenamento de fotos é local (`storage/produtos` ou volume do Railway) e está preparado para migrar ao Supabase Storage; a integração ainda não foi feita.
- O login Supabase foi implementado no painel, mas nenhuma credencial real foi usada neste ambiente; a primeira homologação ainda precisa validar o projeto e o vínculo `auth_user_id`.
- Nenhuma credencial real foi configurada e nenhum serviço pago foi contratado. O custo do laboratório é estimado por tabela configurável, não é faturamento da OpenAI.
- O laboratório não cria efeitos comerciais e não substitui os fluxos da Etapa 4.

## Próxima etapa

**Etapa 4 — Fluxos Ton e Stone simulados:** apresentação da T3 Smart, objeções, fechamento condicionado e fluxo Stone completo. **Não iniciada; aguardando aprovação explícita da operação.**
