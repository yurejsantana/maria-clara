# Arquitetura da homologação automatizada — 3.5.0

A homologação da 3.5 é um motor próprio da operação, executado pela API e persistido no PostgreSQL. Ela não depende do Manus, do navegador aberto ou de uma implementação paralela da Maria Clara. Cada cenário usa o mesmo `processarTurno` do Laboratório: prompt, conjunto comercial, memória, ferramentas, permissões, validador e persistência são os reais.

## Três papéis

| Papel | Modelo | Responsabilidade |
|---|---|---|
| cliente simulado | `modeloCliente` | interpreta o perfil do cenário, revela informações aos poucos, cria dúvidas e objeções, não conhece prompts nem ferramentas e não facilita a aprovação |
| Maria Clara | `modeloMariaClara` | responde pelo fluxo real, com o conjunto e a versão de prompt escolhidos; não usa respostas fixas |
| auditor comercial | `modeloAuditor` | aplica a rubrica 3.5.0, cita evidências por turno, sugere resultado e origem provável; não substitui as verificações determinísticas |

Os modelos são configuráveis por papel. O padrão inicial é `gpt-4.1-mini` para Maria Clara e modelos também configuráveis para cliente e auditor. O motor exige `OPENAI_API_KEY`; sem chave, a criação é recusada com erro claro, em vez de produzir resultado simulado como se fosse real.

## Fluxo de uma execução

1. A interface escolhe modalidade, cenários, modelos, prompt, conjunto, limite de turnos, repetições e orçamento.
2. `iniciarExecucao` valida a seleção, calcula o total de resultados e grava `homologacao_execucoes` e `homologacao_resultados` como pendentes.
3. `rodarExecucao` processa sequencialmente cada cenário/repetição. Antes de cada turno consulta status e custo persistidos; por isso pausa, cancelamento e orçamento são interrompidos de forma cooperativa.
4. O cliente recebe a abertura do cenário e o histórico da Maria Clara. A resposta dele é enviada ao `processarTurno` real no turno seguinte.
5. Ao final, `verificarCenario` roda as verificações determinísticas e o auditor recebe a conversa, o cenário e as verificações.
6. O resultado é gravado com status, nota, conversa, ferramentas, determinismo, auditoria, diagnóstico, tokens e custo estimado.
7. O resumo da execução calcula aprovação, nota média, erros e os critérios comerciais: 90% de aprovação, todos os cenários críticos aprovados, bateria completa e ausência de erro de infraestrutura.

O processamento é iniciado em segundo plano pela API. `retomarExecucoesPendentes` é chamado no boot e recupera execuções pendentes ou em andamento. O mecanismo é persistente, mas não é uma fila distribuída: uma instância da API processa a execução; o worker atual não foi alterado para não duplicar responsabilidades.

## Bateria e rubrica

A bateria versionada tem 100 cenários em `packages/core/src/homologacao/cenarios-v3.5.json`, com 11 categorias nas quantidades aprovadas: 10 qualificação Ton, 10 apresentação de produtos, 10 objeções de preço, 10 taxas/concorrência, 10 fechamento/link, 10 qualificação Stone, 5 Stone fora do território, 5 suporte, 10 segurança comercial, 10 continuidade/memória e 10 situações inesperadas. Cada cenário tem identificador, versão, categoria, objetivo, perfil, abertura, informações, personalidade, objetivo do cliente, objeções previstas, critérios, comportamentos proibidos, condição de encerramento, limite de turnos e criticidade.

Modalidades: `rapido` seleciona 10 prioritários, `intermediario` seleciona 30 de forma distribuída entre categorias, `completo` usa 100 e `personalizado` aceita categorias e IDs. A seleção é determinística e versionada.

A rubrica `RUBRICA_V3_5` tem 13 competências ponderadas, nota mínima 8 e aprovação mínima de 90%. Competências não aplicáveis são excluídas, não recebem zero. O auditor não pode reprovar por achismo: precisa citar evidências e o resultado final é combinado com as verificações determinísticas.

## Verificações determinísticas

`verificarCenario` cobre: link somente após intenção de compra, integridade do link, valores com fonte, parcelas dentro do limite retornado, ausência de oportunidade Stone fora do território, ausência de oferta Ton para Stone fora, contato oficial sem invenção, proteção de dados sensíveis, ausência de confirmação falsa de pagamento/agendamento, ausência de repetição literal e isolamento de integrações externas. Falha crítica reprova o cenário mesmo com nota qualitativa alta.

## Persistência e RLS

A migration `0010_v3_5_homologacao_canais.sql` cria `homologacao_execucoes` e `homologacao_resultados`, adiciona `midias` em `mensagens_teste`, amplia canais e cria histórico. A `0011_v3_5_canal_encaminhamento.sql` apenas reclassifica o 0800 pendente como `encaminhamento`, ainda inativo e sem validação. As tabelas de homologação têm RLS forçada e acesso somente de staff autenticado; a API usa o pool do backend.

## Isolamento

A execução não envia WhatsApp, não cria pedido real, não processa pagamento, não reserva estoque operacional, não notifica pessoas e não altera condições publicadas. Ferramentas externas continuam isoladas; qualquer ação simulada é registrada no diagnóstico da mensagem. O motor não publica prompt, não troca modelo e não aplica correção automática.

## Limitações conhecidas

- O custo é estimado por tokens com os preços configurados para a Maria Clara. Cliente e auditor usam a mesma tabela de preço nesta versão; a separação de preço por modelo é uma pendência para quando houver catálogo de preços por modelo.
- O auditor é uma IA e pode errar. Por isso a revisão humana continua obrigatória e o diagnóstico é uma sugestão.
- A execução é sequencial. Concorrência entre execuções não é habilitada nesta versão para evitar consumo descontrolado.
- A bateria real de 100 cenários não é iniciada sem orçamento autorizado. O sistema não transforma “não executado” em aprovado.
