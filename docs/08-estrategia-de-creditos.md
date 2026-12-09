# Estratégia de desenvolvimento com baixo consumo

Crédito é consumido por tempo de modelo, não por linha de código. O maior desperdício não é digitar devagar: é refazer trabalho por especificação ambígua, reanalisar o mesmo PRD e testar manualmente o que um teste automatizado cobriria.

A estratégia abaixo trata o desenvolvimento como uma esteira de etapas curtas, cada uma com escopo fechado, teste local e entrega verificável.

## O que consome mais

| Fonte de consumo | Peso | Como reduzir |
|---|---|---|
| Reanálise de requisito já documentado | Alto | Ler apenas o documento da etapa e as referências que ele cita |
| Refazer código por requisito descoberto no meio | Alto | Fechar critérios de aceitação antes de codar |
| Teste manual repetido | Médio | Testes automatizados e seeds determinísticas |
| Geração de imagens e navegação web | Médio | Não fazem parte do backend; usar apenas em homologação visual |
| Conversa longa com contexto acumulado | Médio | Uma etapa por sessão, resumo no início |
| Reescrever arquivo inteiro para pequena mudança | Médio | Patch cirúrgico em linhas específicas |
| Modelo caro em tarefa mecânica | Baixo | Modelo econômico para CRUD e testes |

## Regras de condução

**Especificar antes de implementar.** Cada etapa começa com o documento correspondente em `docs/`. O pedido de implementação cita a etapa e o critério de aceitação, sem reabrir a arquitetura.

**Uma etapa por sessão.** Ao terminar, o estado é registrado em `docs/ESTADO.md` com o que foi feito, o que ficou pendente e qual é a próxima etapa. A sessão seguinte começa por esse arquivo, não pelo PRD inteiro.

**Repositório como memória.** Decisões ficam em documentos e código, não na conversa. O agente lê o arquivo, não precisa reconstruir contexto.

**Mock antes de integração.** WhatsApp, OpenAI e backoffice têm simuladores locais. A maior parte do desenvolvimento roda sem chamar serviço externo, o que também evita gasto com API real durante os testes.

**Teste como prova.** Cada critério de aceitação vira um teste automatizado. O CI roda em segundos e substitui a verificação manual.

**Lote de mudanças.** Correções pequenas são agrupadas em uma rodada de patch por arquivo, em vez de uma sessão por ajuste.

**Sem geração de imagem no núcleo.** Fotos de produto vêm da operação. O sistema não gera arte para o painel; usa CSS e componentes.

**Revisão em portões.** A operação revisa as etapas 2, 6 e 11. Entre os portões, o trabalho segue sem reuniões intermediárias.

## Protocolo por etapa

O pedido padrão para iniciar uma etapa segue este formato:

```
etapa N do plano (docs/06-plano-de-implementacao.md).
escopo: [título da etapa].
referências: docs/02, docs/03, docs/09, seção X.
critérios de aceitação: os itens marcados na etapa.
não altere arquitetura, esquema nem regras fora do escopo.
entregue código, testes e atualização do ESTADO.md.
```

O agente lê o mínimo necessário, implementa, roda lint, typecheck e testes, e devolve o diff e o resultado. Se um critério não puder ser cumprido, ele para e explica, em vez de improvisar.

Para correção, o pedido cita o teste que falhou e o comportamento esperado. Não é necessário reenviar o arquivo inteiro nem o histórico da etapa.

## Peso relativo de cada etapa

A tabela serve para planejar orçamento, não para prever crédito exato. O peso considera chamadas de modelo, iterações e testes.

| Etapa | Peso | Observação |
|---|---|---|
| 0 Fundação | Médio | Muito código de configuração, pouca iteração |
| 1 Catálogo, taxas e configuração | Médio | CRUD repetitivo, bom para modelo econômico |
| 2 Regras comerciais | Baixo | Pouco código, muitos testes; alto valor |
| 3 Inteligência e laboratório | Alto | Ajuste de prompt e validação consome chamadas |
| 4 Fluxos simulados | Médio | Regras claras, testadas sem WhatsApp |
| 5 WhatsApp e conversas | Alto | Integração externa exige iteração |
| 6 Follow-up | Médio | Concorrência e tempo |
| 7 Landing page | Baixo | Página estática e formulário |
| 8 CRM e dashboard | Médio | Consultas e gráficos |
| 9 Hardening | Médio | Revisão e correção |

As etapas 3 e 5 concentram cerca de um terço do esforço. Faz sentido tratá-las em sessões separadas, com teste de integração antes de avançar. A etapa 3 roda com gateway simulado, sem gasto de API da Meta.

## Ordem que evita retrabalho

Implementar banco e regras antes da IA evita reescrever o prompt quando a classificação muda. Implementar o laboratório antes do WhatsApp evita depender de número aprovado para testar conversa. Implementar o gateway com simulador evita gastar chamadas reais da Meta em cada teste.

A ordem inversa, começando pela conversa bonita, costuma terminar com regra de negócio espalhada em prompt e retrabalho em todas as camadas.

## Controle de gasto em produção

O custo de IA em produção é separado do custo de desenvolvimento. O sistema registra tokens e custo por turno, tem teto diário configurável e pausa a IA ao atingir o limite, com alerta ao gestor.

O laboratório mostra o custo de cada teste antes de liberar tráfego. Assim, o custo por conversa é medido com dado real, não estimado.

## Sinais de que o processo saiu do trilho

Três sintomas indicam desperdício: a mesma decisão é discutida duas vezes; um arquivo é reescrito para mudar uma linha; um teste manual substitui um teste automatizado que já existe. Nesses casos, o certo é parar, registrar a decisão no documento e retomar com escopo fechado.

## O que não vale a pena economizar

Teste automatizado, revisão de segurança e backup parecem custo no curto prazo e evitam retrabalho caro depois. A economia deve vir de escopo bem definido e execução em lote, não de pular verificação.
