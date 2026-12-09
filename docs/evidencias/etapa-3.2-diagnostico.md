# Etapa 3.2 — diagnóstico da causa raiz e correções

Atualizado em: 2026-12-09

## 1. Causa raiz

A auditoria encontrou falhas de **autoridade do backend** e de **composição do contexto**, não apenas de redação do prompt:

| Sintoma homologado | Causa raiz | Correção |
|---|---|---|
| Cliente Stone recebeu T3 Smart da Ton | `recalcularAutorizacoes` autorizava ofertas e cupons de qualquer marca e mesmo com `podeApresentarOferta=false` | Autorizações filtradas por marca de atendimento e elegibilidade; oferta só entra quando o perfil e o território permitem |
| Ferramentas devolveram Ton para perfil Stone | `consultar_ofertas_e_taxas` não filtrava marca; `consultar_produtos` não filtrava marca/perfil | Filtro por marca no SQL e seleção dinâmica de ferramentas por perfil, intenção e permissão de oferta |
| “T3 Smart da Ton” sem preço passou pelo validador | O validador só reconhecia números, links e contatos; não classificava produto/marca nem distinguia recomendação de menção | `validarRecomendacaoComercial` reconhece produto, marca e marcadores de recomendação; bloqueia `produto_nao_autorizado`, `recomendacao_marca_incompativel` e `oferta_incompativel`; menções neutras ou negativas continuam permitidas |
| Prompt misturava Ton e Stone | `comporPrompt` enviava todos os blocos, não incluía `identidade` na ordem e duplicava memória/fatos | `selecionarBlocosPrompt`: base, identidade e comunicação sempre; técnicas por estágio; Stone/Ton só quando pertinentes; objeções só com objeção detectada; perfil indefinido prioriza qualificação |
| “Quero a maquininha” não era intenção comercial | A extração OpenAI exigia declaração literal e não havia fallback determinístico | `inferirComercialDaMensagem` cobre pedido inicial, “a primeira”, cliente existente, suporte, cancelamento, recrutamento e negócio em operação |
| Consumo alto e repetitivo | Todas as ferramentas e todo o histórico eram reenviados a cada passo; `extrair_informacoes` aparecia na resposta | Ferramentas do turno são um subconjunto elegível; `extrair_informacoes` não volta ao modelo; histórico limitado a 8 mensagens; resultados compactados; cache de entrada registrado |
| Laboratório não explicava a decisão | Não havia diagnóstico persistido por turno | Coluna `diagnostico jsonb` em `mensagens_teste` e painel de inspeção individual |

## 2. Autoridade do backend

O backend continua sendo a fonte de verdade para classificação, território, intenção validada, elegibilidade, permissão de oferta, produtos, descontos e próxima ação. A IA recebe apenas fatos, pendências, objetivo e ações permitidas; o validador pode bloquear a resposta mesmo quando o modelo tenta recomendar algo fora da permissão.

- Cliente Stone com território desconhecido recebe `esclarecer_cidade` e não pode apresentar oferta.
- Cliente Stone fora do território segue `intervencao_humana` e não cria oportunidade Stone.
- Oferta bloqueada não é liberada por linguagem natural (“quero o preço”, “me mostra a T3”).
- O modo simulado também respeita a seleção de ferramentas; ele não executa produtos/ofertas quando o perfil ainda não é elegível.

## 3. Prompts dinâmicos

Ordem e seleção atuais:

1. `base` — sempre.
2. `identidade` — sempre; identifica Maria Clara como assistente virtual da operação.
3. `comunicacao` — sempre.
4. `tecnicas` — por estágio do funil.
5. `stone` ou `ton` — somente quando o perfil ou a marca de interesse exige.
6. `objecoes` — somente quando `detectarObjecao` encontra objeção relevante.

O painel Inteligência e as versões V2 editáveis no banco não são alterados pela Etapa 3.2. A migration `0008` só adiciona `diagnostico` em `mensagens_teste`.

## 4. Naturalidade

- Fatos já conhecidos não são perguntados novamente.
- A resposta recebe fatos, pendências, objetivo e ações permitidas, sem formulário rígido.
- Pedido explícito de preço não exige nova autorização para consultar; a ferramenta é liberada quando o perfil é elegível.
- Confirmações repetitivas e elogios artificiais são evitados pelas instruções de comunicação e pelo contexto enxuto.
- Suporte, cancelamento, relacionamento, contratação adicional e nova contratação permanecem rotas distintas.

## 5. Consumo de tokens e custo

Comparação estática de composição, gerada por `scripts/evidencia-etapa3.2.ts`:

| Item | Antes | Depois | Variação |
|---|---:|---:|---:|
| Tokens estimados do contexto (caracteres/4) | 16.137 | 9.299 | −42,4% |
| Blocos de prompt | base, identidade, comunicação, ton, stone, técnicas, objeções | base, identidade, comunicação, técnicas, stone | 5 em vez de 7 |
| Ferramentas expostas | 9 | 5 | −4 |
| Mensagens de histórico | 12 | 8 | −4 |

A estimativa é local e não representa cobrança da OpenAI. O ambiente não tem chave real, então não há comparação de faturamento real. O adaptador passou a capturar `input_tokens_details.cached_tokens`; a fórmula de custo aplica preço de entrada, saída e cache configurável em R$, com preços padrão de 0,40/1,60 por 1 milhão e cache configurável. O laboratório separa consumo simulado e real.

## 6. Testes obrigatórios

| # | Cenário | Teste |
|---|---|---|
| 1 | R$ 15 mil não recebe Ton | `cenário real de Stone com R$ 15 mil, cidade desconhecida e resposta Ton é bloqueado` |
| 2 | Stone sem cidade valida território | mesmo teste: `territorio.resultado = desconhecido` e `proximaAcao = esclarecer_cidade` |
| 3 | R$ 5 mil segue Ton | `faixas de faturamento seguem a classificação Ton, qualificação e Stone` |
| 4 | Sem faturamento permanece em qualificação | mesmo teste: `faturamento_ausente` e oferta bloqueada |
| 5 | Exatamente R$ 10 mil é Stone | mesmo teste: perfil `stone` |
| 6 | Negócio não inaugurado sem projetado é indefinido | `classificação não usa faturamento informado quando negócio não iniciou e não há projetado` |
| 7 | Correção de faturamento reclassifica | `ferramenta de extração atualiza fatos no meio do turno e provoca nova avaliação` |
| 8 | Stone fora do território segue direcionamento | `cidade fora do território não libera oportunidade Stone` |
| 9 | Oferta bloqueada não é liberada por linguagem | cenário Stone R$ 15 mil: pedido de preço mantém `podeApresentarOferta=false` |
| 10 | Recomendação incompatível sem preço é bloqueada | `validador bloqueia recomendação de produto Ton para perfil Stone sem preço` |
| 11 | Intenção comercial inicial | `intenção comercial inicial é reconhecida sem exigir a palavra contratar` |
| 12 | Blocos irrelevantes não interferem | `prompt contextual omite bloco de marca incompatível e objeção sem objeção` |
| 13 | Nenhum efeito externo no laboratório | `laboratório conversa sem Meta e não cria efeitos comerciais` |
| 14 | Prompts e dados preservados | `prompts cadastrados e dados comerciais permanecem intactos durante a atualização` |

Também foi adicionada a regressão `modo simulado também respeita as permissões de ferramentas do turno`.

## 7. Limitações

- Não houve chamada real à OpenAI neste ambiente; a qualidade do modelo real continua pendente de homologação.
- Os números de tokens são estimativas estáticas de composição, não telemetria de faturamento.
- A migration `0008` foi aplicada no banco de desenvolvimento; a suíte aplica todas as migrations no banco de teste.
- Nenhum prompt, credencial, configuração comercial ou dado existente foi alterado.
- A Etapa 4 não foi iniciada.
