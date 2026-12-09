# Etapa 3.3 — autonomia conversacional e informação geral

## Contexto

A Etapa 3.2 foi implantada no Railway com Supabase Auth e OpenAI real. Na homologação, o proprietário testou um atendimento em que o cliente pedia uma máquina, não sabia informar o faturamento e queria conhecer as soluções. A Maria Clara respondeu de forma burocrática, tratou a coleta de faturamento como pergunta obrigatória, bloqueou uma explicação geral sobre produto por conter a palavra “taxas” e, após duas tentativas de correção, acionou intervenção humana. O resultado foi insatisfatório para um primeiro contato comercial.

A auditoria encontrou problemas independentes no validador, na seleção de ferramentas, na composição das restrições e no fallback. O backend precisava continuar controlando o que pode ser oferecido, mas não deveria impedir que a IA respondesse dúvidas gerais, criasse contexto e conduzisse a qualificação em outro ritmo.

## Princípio arquitetural

O backend controla permissões comerciais; a IA controla a conversa.

O domínio determinístico continua responsável por classificação, território, elegibilidade, condições, descontos, links, transições e ações externas. A IA decide como responder, perguntar, investigar, tratar objeções e retomar a qualificação, sem sobrescrever essas regras. A próxima ação determinística passa a expressar uma **necessidade pendente**, não uma mensagem obrigatória: se o objetivo é coletar faturamento, a IA pode primeiro explicar produtos, responder dúvidas e só depois perguntar.

## Quatro níveis de permissão

| Nível | Conteúdo | Condição |
|---|---|---|
| Informação geral | Produtos, características, benefícios e diferenças entre marcas | Sempre disponível, inclusive com perfil indefinido |
| Recomendação personalizada | Sugestão de produto adequado ao contexto | Informações suficientes e compatíveis com a marca e o território |
| Oferta comercial | Preços, taxas, descontos, cupons e links | Elegibilidade e condições autorizadas no turno |
| Execução comercial | Criar oportunidade, gerar link, registrar venda ou ação externa | Permissões, confirmações e regras determinísticas |

Os níveis são devolvidos em `avaliacao.niveisPermissao` e exibidos no diagnóstico do laboratório. Eles são independentes: é possível informar sem recomendar, recomendar sem ofertar e ofertar sem executar.

## Causa raiz

| Sintoma | Causa encontrada | Correção |
|---|---|---|
| Explicação geral bloqueada por mencionar “taxas” | `validarSaidaIA` bloqueava qualquer texto com `taxa`, `oferta` ou `promoção` quando `podeApresentarOferta=false` | Bloqueio de oferta passou a exigir marcador comercial concreto: valor, desconto, cupom, promoção, link ou condição numérica |
| Menção neutra a produto tratada como recomendação | `validarRecomendacaoComercial` bloqueava qualquer produto T1/T2/T3 com oferta bloqueada | Marcadores de recomendação mais estritos; menção informativa ou negativa é permitida; recomendação exige contexto de escolha ou indicação |
| Catálogo indisponível antes da classificação | `selecionarFerramentas` não expunha `consultar_produtos` e a ferramenta retornava vazio com perfil indefinido | Catálogo informativo sempre exposto, sem preços, taxas ou links; produtos ativos da marca/perfil retornados como informação geral |
| Próxima ação transformada em pergunta obrigatória | `restricoesDoTurno` dizia “execute primeiro a próxima ação pendente” e “não apresente produto específico” | Restrições reescritas como objetivo pendente; resposta à dúvida do cliente tem prioridade; retomada da qualificação é permitida depois |
| Correção genérica repetia o mesmo erro | Mensagem ao modelo não indicava alternativas permitidas | `orientacaoCorrecao(problemas)` informa o que evitar e o que pode ser feito no lugar |
| Intervenção humana por falta de faturamento | Fallback seguro sempre pedia humano, mesmo quando a conversa podia continuar | Fallback comercial responde com informação geral e retoma a qualificação sem encaminhamento humano |
| Rejeições invisíveis | Respostas rejeitadas não eram persistidas | Diagnóstico grava `respostasRejeitadas` mascaradas, com motivo, problemas e texto recusado |
| Prompt sem exemplos comerciais | Diretrizes eram listas extensas de regras | Exemplos curtos de conversa comercial e diretrizes de autonomia, sem alterar prompts V2 publicados |

## Alterações por arquivo

**`packages/core/src/ia/validacao.ts`.** Marcadores de recomendação e de oferta separados. A oferta só é bloqueada com valor, desconto, cupom, promoção, link ou condição numérica. Menção neutra a produto é permitida. Motivos cumulativos `oferta_incompativel`, `produto_nao_autorizado` e `recomendacao_marca_incompativel`. Nova função `orientacaoCorrecao(problemas)` com alternativas permitidas.

**`packages/core/src/ia/ferramentas.ts`.** `consultar_produtos` é sempre exposto como catálogo informativo; ofertas e calculadora continuam condicionadas à elegibilidade. A descrição da ferramenta deixa claro que preços, taxas e links exigem elegibilidade.

**`packages/core/src/ia/prompt.ts`.** Diretrizes de autonomia, informação geral e próxima ação como necessidade pendente. A resposta à dúvida do cliente vem antes da retomada da qualificação. Não encerrar por falta de faturamento. Três exemplos comerciais curtos e objeções ampliadas (“mercado pago”, “já uso”, “outra maquininha”). Nenhuma versão V2 publicada foi alterada.

**`packages/core/src/ia/tipos.ts`.** Novo tipo `NiveisPermissaoComercial` e campo `DadosClientePrompt.niveisPermissao`.

**`apps/api/src/ia/servico.ts`.** `niveisPermissaoDaAvaliacao` calcula os quatro níveis. `resumoAvaliacao` inclui `objetivoPendente` e `niveisPermissao`. Produtos ativos informativos entram em `produtosPermitidos`. `consultar_produtos` filtra por marca/perfil sem preços. Restrições reescritas. Correção usa `orientacaoCorrecao`. `respostasRejeitadas` são mascaradas e persistidas. Fallback comercial não encaminha humano. `encaminhamentoHumano` entra no diagnóstico e no retorno. Corrigido o registro de resultados de ferramentas com retorno antecipado.

**`apps/web/src/pages/Laboratorio.tsx`.** Tipos de `respostasRejeitadas`, `encaminhamentoHumano` e `permissoes.niveis`; exibição dos níveis de permissão e das respostas rejeitadas no diagnóstico.

## Testes

A suíte passou de 87 para **90 testes, todos aprovados**. Os cenários novos e atualizados cobrem:

1. `consultar_produtos` retorna catálogo informativo antes da classificação.
2. Informação geral sobre T3 Smart e “taxas competitivas”, sem valores, é aceita.
3. Cliente que não sabe o faturamento recebe explicação e continua a conversa sem encaminhamento humano.
4. Resposta que explica produto antes da classificação não é interrompida por menção a taxas.

Os testes adversariais anteriores de invenção de valores, oferta incompatível, desconto indevido, marca incompatível e execução não autorizada continuam passando.

## Limitações

- A validação desta etapa usou o modo simulado e provedores falsos nos testes. A qualidade do GPT-5.2 e do GPT-4.1 Mini precisa ser repetida na homologação real.
- Não foi adicionada migration: o diagnóstico da Etapa 3.2 já possui a coluna JSONB `mensagens_teste.diagnostico`.
- O catálogo informativo devolve os produtos ativos, mas características e benefícios dependem do cadastro da operação; produtos sem cadastro detalhado não inventam atributos.
- A homologação comercial continua pendente. A Etapa 4 não foi iniciada.
