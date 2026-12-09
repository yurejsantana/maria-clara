# Maria Clara — especificação técnica v1.0

Este pacote responde à primeira missão do PRD: analisar o documento, propor a arquitetura definitiva, definir o banco e os módulos, apontar riscos e pendências, ordenar a implementação e explicar como o sistema vive sem o Manus. As etapas 0 a 3 estão implementadas e a Etapa 3.1 (revisão da inteligência e preparação para homologação) foi concluída; a Etapa 4 e as seguintes aguardam aprovação. Nenhum serviço pago foi contratado nem credencial real foi configurada.

A conclusão central: o sistema funciona como um monólito modular em TypeScript, com PostgreSQL como fonte da verdade e fila no próprio banco, WhatsApp Cloud API oficial, OpenAI Responses API e n8n apenas como camada opcional. A IA conversa; as regras comerciais rodam em código.

## O que está aqui

| Documento | Responde a |
|---|---|
| [01-arquitetura.md](01-arquitetura.md) | Arquitetura definitiva, componentes, fluxo de mensagem, implantação e alternativas descartadas |
| [02-modelo-de-dados.md](02-modelo-de-dados.md) | Modelo relacional, invariantes, índices, RLS, retenção e migrations |
| [03-modulos.md](03-modulos.md) | Módulos, dependências, contratos de API e fronteiras |
| [04-riscos.md](04-riscos.md) | Riscos técnicos, probabilidade, impacto e contingência |
| [05-pendencias.md](05-pendencias.md) | Informações que a operação precisa fornecer e o que cada uma trava |
| [06-plano-de-implementacao.md](06-plano-de-implementacao.md) | Ordem das 10 etapas, critérios de aceitação e cronograma |
| [07-operacao-sem-manus.md](07-operacao-sem-manus.md) | Instalação, variáveis, backup, exportação, monitoramento e checklist de saída |
| [08-estrategia-de-creditos.md](08-estrategia-de-creditos.md) | Como conduzir o desenvolvimento com menos retrabalho e menos consumo |
| [09-regras-e-fluxos.md](09-regras-e-fluxos.md) | Classificação, território, debounce, validação, Ton, Stone e follow-up em detalhe |
| [10-revisao-1.1.md](10-revisao-1.1.md) | Os dez ajustes aprovados e o efeito no plano |
| [12-guia-implantacao.md](12-guia-implantacao.md) | Passo a passo de GitHub privado, Railway, Supabase, OpenAI e primeiro acesso |

Os artefatos de apoio estão em [`db/`](../db) e [`diagramas/`](../diagramas): DDL de referência, políticas de RLS, carga inicial, diagrama de arquitetura e modelo de dados.

## Decisões que mudam o PRD

Quatro ajustes técnicos preservam as regras de negócio e melhoram a operação. Todos podem ser revertidos se a operação preferir o caminho original.

**Backend próprio no lugar de Edge Functions.** Debounce, envio espaçado, follow-up e lock por lead precisam de processo contínuo. Funções serverless não mantêm timers entre invocações e têm limite de execução. A API e o worker rodam em Docker, com Supabase como banco, auth e storage.

**Fila no PostgreSQL.** O pg-boss evita um serviço de Redis no MVP e mantém o agendamento no mesmo banco dos dados. A troca para Redis fica restrita à camada de fila se o volume crescer.

**n8n fora do caminho crítico.** O PRD sugere n8n para automação. Ele continua presente para investimento de tráfego, resumo gerencial e sincronizações, mas não processa conversa. Notificação ao backoffice é feita pelo worker, porque precisa de garantia de entrega.

**Classificação e preço fora da IA.** O modelo extrai faturamento e redige; a classificação, o desconto, o território e a elegibilidade são calculados em código. Isso atende ao requisito do PRD e elimina a maior fonte de erro comercial.

## Números do desenho

O banco tem 31 tabelas e 24 tipos enumerados. O MVP tem 10 etapas e 53 dias de desenvolvimento, cerca de 11 semanas com um desenvolvedor. A primeira versão atende uma operação, sem multiempresa.

O piloto precisa de 20 leads reais para validar tom, classificação e follow-up antes de liberar tráfego.

## O que depende da operação

Cinco itens têm prazo externo e devem começar na primeira semana: número verificado no WhatsApp Business, app na Meta Business, token permanente, chave da OpenAI e definição do modelo inicial. A lista completa está em [05-pendencias.md](05-pendencias.md).

## Próximo passo

As etapas 1 a 3.1 estão implementadas, somando 79 testes aprovados. O estado detalhado e as evidências estão em [ESTADO.md](ESTADO.md) e em [`evidencias/`](evidencias); os critérios da Etapa 3.1 estão em [`evidencias/etapa-3.1-criterios.md`](evidencias/etapa-3.1-criterios.md) e o guia de homologação em [12-guia-implantacao.md](12-guia-implantacao.md). A Etapa 4 (fluxos Ton e Stone simulados) começa somente após nova aprovação da operação.
