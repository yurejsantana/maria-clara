# Modelo de dados

O banco tem 31 tabelas, organizadas por domínio, com chaves estrangeiras, enums para estados fechados e índices nos acessos previstos. O DDL de referência está em [`db/schema.sql`](../db/schema.sql), validado em PostgreSQL 16. A carga inicial está em [`db/seed.sql`](../db/seed.sql) e as políticas de acesso em [`db/rls.sql`](../db/rls.sql).

![Diagrama entidade-relacionamento](../diagramas/modelo-de-dados.png)

## Princípios

O PostgreSQL é a fonte da verdade de tudo: conversa, configuração, agendamento e fila. Nenhum estado comercial vive apenas na memória do processo ou no Redis.

Textos de status usam `enum` do banco em vez de strings livres. Isso impede gravar `"em negociacao"` quando o código espera `em_negociacao`, e permite que o painel monte os funis a partir do próprio tipo.

Dinheiro usa `numeric`, nunca `float`. Percentuais de taxa usam `numeric(5,2)`. O valor final da oferta é coluna gerada, então não existe divergência entre o preço exibido e o calculado.

Toda tabela tem `criado_em`, e as principais têm `atualizado_em` mantido por trigger. Exclusão é física e deliberada: não há `deleted_at`, porque o PRD pede exclusão de dados do titular e soft delete dificultaria o cumprimento.

## Domínios

| Domínio | Tabelas | Função |
|---|---|---|
| Equipe e acesso | `perfis` | Vínculo entre usuário do Supabase Auth, papel e status |
| Configuração | `configuracoes`, `municipios_brasil`, `cidades_territorio`, `canais_oficiais`, `feriados` | Parâmetros editáveis e base geográfica |
| Aquisição | `campanhas`, `investimento_trafego` | Origem do lead e custo de mídia |
| Catálogo | `produtos`, `produto_midias`, `ofertas` | Equipamentos, fotos, preço, desconto, link e cupom |
| Taxas | `faixas_faturamento`, `regulamentos`, `taxas` | Percentuais por bandeira, prazo, modalidade e vigência |
| Inteligência | `prompts`, `prompt_versoes`, `objecoes`, `base_conhecimento` | Instruções versionadas e material de apoio |
| Atendimento | `leads`, `conversas`, `mensagens`, `webhook_eventos` | Histórico completo e idempotência |
| CRM e vendas | `oportunidades_stone`, `vendas_ton` | Encaminhamento Stone e fechamento Ton |
| Follow-up | `followup_cadencias`, `followup_passos`, `followup_agendamentos` | Cadências e execução persistente |
| Operação | `eventos_integracao`, `logs_auditoria` | Rastreio de integrações e ações |
| Testes e LGPD | `sessoes_teste`, `solicitacoes_titular` | Laboratório isolado e direitos do titular |

## Entidades centrais

### leads

Representa a pessoa e o negócio. O telefone é único e normalizado em E.164, porque é a chave natural de contato no WhatsApp.

Campos de qualificação: `negocio_em_operacao`, `faturamento_informado`, `faturamento_min`, `faturamento_max`, `faturamento_projetado`, `faturamento_base` e `faixa_id`. `faturamento_base` guarda o número usado na classificação, para auditoria. A faixa é interpretada pelo backend, não pelo modelo.

`perfil` é `indefinido`, `ton` ou `stone`, sempre calculado em código. As colunas `estagio_ton` e `estagio_stone` são exclusivas: o check exige o estágio da marca classificada e ignora o da outra.

`tipo_cliente` (`novo`, `cliente_stone`, `cliente_ton`, `cliente_ambos`, `indefinido`) e `intencao` (`contratar`, `suporte`, `cancelamento`, `duvida`, `recrutamento`, `outro`) definem o roteamento de quem já é cliente. Eles são preenchidos na qualificação e nunca sobrescritos por uma campanha.

`memoria` guarda fatos estruturados (cidade, estabelecimento, objeções já tratadas, preferência de retorno). `resumo` guarda o texto rolante da conversa. `status_ia` alterna entre `ativa`, `pausada` e `humana`.

`is_teste` isola o laboratório. Todo envio externo verifica essa flag antes de chamar a Meta, em duas camadas: serviço de conversa e gateway.

### conversas e mensagens

`conversas` representa uma janela de atendimento. O índice parcial `ux_conversa_ativa` garante uma conversa aberta por lead. `janela_expira_em` é recalculado a cada mensagem recebida (24 horas).

`mensagens` guarda entrada e saída com `wamid` único. O campo `payload` preserva o objeto original da Meta para auditoria e reprocessamento. `status` segue `pendente`, `enviada`, `entregue`, `lida`, `falha`, `cancelada`.

`turno_versao` identifica o turno que gerou cada mensagem. Quando chega contexto novo, `conversas.versao_turno` avança e o envio compara as duas versões: mensagem de turno antigo é cancelada antes de sair. Isso evita responder a uma pergunta já superada.

### taxas

Cada linha é uma taxa vigente para uma combinação de plano, bandeira, prazo, modalidade, parcelas, faixa e período. `fonte` é obrigatória e registra de onde veio o número. `vigencia_inicio` e `vigencia_fim` permitem histórico, e `ativo` permite retirar uma linha sem apagar.

A restrição de exclusão `ex_taxas_vigencia` usa `btree_gist` para impedir que duas taxas da mesma combinação comercial tenham intervalos de vigência sobrepostos. `faixa_id` nulo é tratado como um valor fixo, então a regra vale também para taxas sem faixa. O índice `ux_taxas_vigente` continua impedindo duplicidade exata.

A consulta sempre filtra pela data corrente, então uma taxa nova não altera o passado. O histórico fica preservado para auditoria.

### ofertas

Cada oferta liga um produto a um preço praticado. `valor_final` é `round(valor_tabela * (1 - desconto_percentual/100), 2)`, calculado pelo banco. Para a T3 Smart, a carga inicial produz R$ 143,91 a partir de R$ 191,88 com 25%.

`link_contratacao` e `cupom` ficam na oferta, não no produto, porque podem mudar por campanha ou vigência.

### followup_agendamentos

Um registro por passo de cadência, lead e ciclo. A chave única `(lead_id, passo_id, ciclo)` impede disparo duplicado. `status` controla a vida do agendamento, e `motivo` registra por que foi cancelado.

O scheduler lê `agendado_para <= now()` com `status = 'pendente'`. Cada execução muda o status para `enfileirado` de forma atômica antes de publicar o job, o que impede dois workers de pegarem o mesmo registro.

### oportunidades_stone e vendas_ton

`oportunidades_stone` tem um registro por lead (`lead_id` único). `notificacao_wamid` comprova o envio ao backoffice, e `confirmado_em` registra o aceite técnico. Reenvio só acontece por ação explícita do operador.

`vendas_ton` separa link enviado de pagamento confirmado. `status` começa em `link_enviado`, passa por `aguardando_pagamento` e só vira `pago` com confirmação. `comissao_estimada` e `comissao_confirmada` são colunas distintas, para o dashboard não misturar previsão com caixa.

## Histórico comercial da Etapa 2

A migration `0004_regras_comerciais.sql` mantém as decisões determinísticas auditáveis sem alterar os enums existentes. `leads` recebe `intencao_detalhada`, `classificacao_status`, `territorio_resultado` e `proxima_acao`; a intenção detalhada usa texto validado para cobrir contratação adicional e relacionamento sem recriar o enum legado.

`classificacoes_comerciais` registra perfil anterior e novo, limite vigente, faturamento-base, fonte, motivo, contradição, fatos extraídos e justificativa. `intencoes_lead` registra tipo de cliente, intenção, marca, rota, canal validado e motivo. `transicoes_funil` registra funil, estágio anterior, estágio novo, motivo e ator. `acoes_comerciais_pendentes` tem índice único apenas para ações `pendentes` e guarda o motivo do cancelamento.

`taxas_snapshots` guarda uma cópia JSON da taxa efetivamente usada, com hash e vínculo opcional ao lead. O hash é a chave idempotente: a mesma taxa produz o mesmo snapshot; uma alteração futura produz outro snapshot sem modificar o anterior.

## Invariantes

Estas regras são garantidas por constraint ou por transação no backend, não por convenção.

| Regra | Onde é garantida |
|---|---|
| Um lead por telefone | `leads.telefone unique` |
| Uma conversa aberta por lead | índice parcial em `conversas` |
| Uma mensagem por `wamid` | índice único parcial em `mensagens` |
| Webhook processado uma vez | `webhook_eventos.hash unique` |
| Um encaminhamento Stone por lead | `oportunidades_stone.lead_id unique` |
| Um passo de follow-up por lead e ciclo | `followup_agendamentos (lead_id, passo_id, ciclo)` |
| Taxa sem duplicidade vigente | índice único e restrição de exclusão `ex_taxas_vigencia` |
| Município válido fora do território não é confundido com inexistente | base `municipios_brasil` e validação em três estados |
| Cliente existente não vira lead novo | `tipo_cliente` e `intencao` obrigatórios antes da oferta |
| Desconto só na adesão | o desconto existe apenas em `ofertas`; taxas não têm campo de desconto |
| Classificação coerente | `perfil` calculado em código; check exige o estágio correspondente |
| Teste não gera efeito externo | `leads.is_teste` verificado no gateway de envio |

## Índices

Os índices seguem as consultas do painel e do worker:

- `leads (perfil, atualizado_em desc)` para os funis.
- `leads (proximo_followup_em) where not null` para a fila de retomada.
- `mensagens (lead_id, ocorrida_em desc)` para abrir a conversa.
- `mensagens (conversa_id, ocorrida_em)` para montar o contexto da IA.
- `followup_agendamentos (agendado_para) where status = 'pendente'` para o scheduler.
- `taxas (plano, bandeira, prazo, modalidade, parcelas, periodo)` para a calculadora.
- `base_conhecimento` com GIN em `busca` para recuperação textual.
- `logs_auditoria (entidade, entidade_id, criado_em desc)` para auditoria.

## Acesso e segurança

A RLS fica habilitada e forçada em todas as tabelas de negócio. A única política é `staff_select`, que libera leitura para usuários `authenticated` cujo `auth_user_id` exista em `perfis` com `ativo = true`.

Nenhum papel `anon` ou `authenticated` tem insert, update ou delete. A escrita passa pelo backend com `service_role`, que valida o JWT, confere o papel e registra a ação em `logs_auditoria`. O frontend nunca acessa tabela diretamente.

Tabelas técnicas (`webhook_eventos`, `eventos_integracao`) ficam sem política e fora do alcance do frontend.

## Retenção e LGPD

Mensagens e payloads são dados pessoais. A política padrão é manter o histórico por 24 meses após a última interação e então anonimizar o conteúdo, preservando apenas métricas agregadas. O prazo é configurável em `configuracoes`.

O endpoint `POST /api/v1/titulares/:id/solicitacoes` registra pedidos de exportação ou exclusão em `solicitacoes_titular`. A exclusão remove mensagens, memória e mídia, mantém a linha do lead anonimizada para não quebrar relatórios históricos e é registrada em auditoria.

A exportação gera um JSON com lead, conversas, mensagens, oportunidades e vendas, entregue por link assinado com validade curta.

## Migrations

O DDL deste documento é a referência, não o artefato de produção. A implementação começa com uma migration inicial que cria extensões, tipos, tabelas, índices e triggers. As seguintes entram por pasta `supabase/migrations` com timestamp, aplicadas por `supabase db push` ou pela CLI `node-pg-migrate` quando o banco for próprio.

Regras para migrations:

- Nunca alterar migration já aplicada em produção.
- Mudança de enum usa `alter type ... add value`, sem recriar o tipo.
- Remoção de coluna exige etapa de desuso: parar de usar, depois remover.
- Toda migration tem `up` e `down` testados em banco vazio e em cópia de produção.
- A carga de catálogo e taxas não vai em migration; fica em seed idempotente, porque é dado operacional.

## Dados iniciais

O seed cria 24 parâmetros de configuração, a base do IBGE com 5.570 municípios e as cinco cidades do território, os quatro equipamentos Ton com oferta a 25%, as três faixas de faturamento do PRD, o plano Ton Mega+ e as taxas promocionais informadas.

Os telefones oficiais entram nulos e inativos, e os links de contratação ficam vazios. São dados que dependem da operação e não podem ser inventados.

As taxas promocionais estão gravadas com `fonte = 'PRD v1.0 — confirmar prazo e vigência'` e prazo `um_dia_util`. O PRD define a prioridade por recebimento em um dia útil, mas não declara o prazo da tabela promocional; a linha existe para teste e deve ser confirmada antes da produção.
