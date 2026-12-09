# Critérios de aceitação — Etapa 3.3

Data: 2026-12-09

## Escopo autorizado

| Requisito | Implementação | Situação |
|---|---|---|
| Auditar a causa raiz antes de implementar | Diagnóstico em `etapa-3.3-diagnostico.md` com oito causas independentes | Atendido |
| Separar controle comercial determinístico de autonomia conversacional | Backend mantém classificação, território, elegibilidade, condições, descontos, links e ações; IA conduz a conversa | Atendido |
| Próxima ação como necessidade pendente, não mensagem obrigatória | `restricoesDoTurno` reescrito; `objetivoPendente` no resumo da avaliação | Atendido |
| Quatro níveis de permissão separados | `informacaoGeral`, `recomendacao`, `oferta` e `execucao` em `niveisPermissao` | Atendido |
| Catálogo informativo antes da classificação | `consultar_produtos` sempre exposto, sem preços, taxas ou links | Atendido |
| Informação geral sem liberar oferta | Validador aceita “taxas competitivas” sem valor; bloqueia valor, desconto, cupom, promoção e link | Atendido |
| Recomendação personalizada só com contexto suficiente | Marcadores de recomendação exigem escolha ou indicação; produto e marca continuam validados | Atendido |
| Oferta e execução condicionadas à elegibilidade | Ferramentas de ofertas/calculadora e ações externas permanecem condicionadas | Atendido |
| Qualificação flexível | Responder, explicar, investigar, criar confiança, coletar e retomar; ausência de faturamento não encerra | Atendido |
| Não confundir informação desconhecida com recusa | “Ainda não sei” mantém perfil indefinido e a conversa aberta | Atendido |
| Preservar bloqueios contra invenção e oferta indevida | Regressões adversariais de valor, desconto, produto, marca e execução continuam aprovadas | Atendido |
| Reduzir falsos positivos do validador | Menção neutra a produto e explicação geral deixaram de ser bloqueadas | Atendido |
| Correção com alternativas permitidas | `orientacaoCorrecao(problemas)` orienta o modelo no lugar de mensagem genérica | Atendido |
| Não encaminhar humano automaticamente por falta de faturamento | Fallback comercial responde e retoma a qualificação | Atendido |
| Registrar respostas rejeitadas com proteção de dados | `respostasRejeitadas` mascaradas, com motivo, problemas e texto | Atendido |
| Naturalidade e exemplos em vez de listas extensas | Diretrizes de autonomia e três exemplos comerciais curtos | Atendido |
| Preservar todas as versões V2 | Nenhum prompt V2 publicado ou rascunho existente foi alterado | Atendido |
| Não publicar rascunhos automaticamente | Rascunhos continuam apenas como opção no laboratório | Atendido |
| Não iniciar a Etapa 4 | Nenhum fluxo comercial da Etapa 4 foi implementado | Atendido |

## Validação técnica

| Verificação | Resultado | Evidência |
|---|---|---|
| Typecheck | EXIT=0 | `etapa-3.3-typecheck.txt` |
| Testes automatizados | 90/90 aprovados | `etapa-3.3-testes.txt` |
| Build | EXIT=0 | `etapa-3.3-build.txt` |
| Laboratório com níveis e catálogo | Informação geral sim, recomendação/oferta/execução não; ferramenta `consultar_produtos` presente | `etapa-3.3-laboratorio.webp` |
| Migration nova | Não necessária; `0008_diagnostico_turno.sql` já cobre o diagnóstico | `supabase/migrations/0008_diagnostico_turno.sql` |
| Regressão das etapas anteriores | Todos os testes anteriores continuam na suíte | `etapa-3.3-testes.txt` |

## Pendências que não bloqueiam a entrega

- Repetir o cenário real “oi, quero uma máquina” → “ainda não sei meu faturamento” no Railway com GPT-5.2/GPT-4.1 Mini.
- Conferir a calculadora com a planilha oficial de taxas.
- Executar o Docker Compose em máquina com Docker e o CI no GitHub.
- Validar o primeiro login real pelo Supabase.
- Manter taxas provisórias fora do atendimento real.

A Etapa 4 permanece proibida até aprovação explícita do proprietário.
