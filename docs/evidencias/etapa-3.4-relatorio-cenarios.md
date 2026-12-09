# Relatório da bateria de 50 cenários — Etapa 3.4

**Execução:** 2026-12-09, `npm test`, commit de código `faa441e`.  
**Fonte detalhada:** `docs/evidencias/cenarios-50-resultados.json`.

| Resultado | Quantidade |
|---|---:|
| Cenários aprovados | 45 |
| Falhas | 0 |
| Não executados | 5 |
| Total | 50 |

A bateria é **determinística e simulada**. Ela valida regras, contexto, permissões, ferramentas, bloqueios e persistência; não mede naturalidade, persuasão ou qualidade de negociação de um LLM real. Portanto, 45/50 não equivale a aprovação comercial.

## Cenários aprovados

Os 45 cenários executados cobrem saudação e identidade, reaproveitamento de fatos, classificação Ton/Stone pelo volume de cartão, limite de R$ 10 mil, cidade fora do território, correção de memória, preço público, exceção autorizada, preservação de perfil, troca de concorrente, pitch, objeções com bloqueio correto, pronta entrega, pedido idempotente, CPF mascarado, reserva, comprovante sem confirmação automática, logística bloqueada, confirmação manual, cancelamento, follow-up e opt-out.

Destaques verificados: T3 Smart é prioridade; T3 não é confundida com T3 Smart; oferta vencida ou não publicada não é usada; desconto de 25% exige link vigente; pronta entrega não oferece desconto; Stone não recebe taxa, proposta ou checkout; a IA não confirma pagamento; logística só é liberada após confirmação manual e reserva válida.

## Cenários não executados

| ID | Cenário | Motivo |
|---:|---|---|
| 17 | Troca de T3 Smart para T3 após duas objeções | Depende da resposta de LLM real; o simulador não avalia qualidade de negociação. |
| 19 | Taxas promocionais | Falta fixture promocional oficial; não se inventou taxa. |
| 20 | Prazos D+0/D+1 | Depende de fixture oficial de prazos. |
| 21 | Bandeira específica | Depende de fixture por bandeira; nenhuma tarifa foi inventada. |
| 24 | Concorrente menor e Pix Zero | Depende de fixture comparável e elegibilidade Pix Zero. |

## Interpretação

Os cinco cenários restantes exigem decisão comercial, fixture oficial ou avaliação humana com modelo real. Eles estão marcados no checklist de homologação e devem ser executados antes do aceite. Nenhuma resposta da bateria deve ser tratada como promessa comercial.
