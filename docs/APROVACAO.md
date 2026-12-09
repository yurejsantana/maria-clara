# Aprovação da arquitetura

**Status: aprovada em 08/12/2026, com os ajustes da revisão 1.1.** As decisões D1 a D12 foram aprovadas; os ajustes estão em `10-revisao-1.1.md`.

A implementação só começa depois desta revisão. Para cada decisão, marque **aprovar** ou **ajustar** e escreva a observação quando necessário.

## Decisões técnicas

| # | Decisão | Padrão proposto | Aprovar | Ajustar |
|---|---|---|---|---|
| D1 | Runtime | Node.js + Fastify, API e worker separados | [x] | [ ] |
| D2 | Fila | pg-boss no PostgreSQL, sem Redis | [x] | [ ] |
| D3 | IA | OpenAI Responses API com orquestrador próprio | [x] | [ ] |
| D4 | WhatsApp | Cloud API oficial, integração direta | [x] | [ ] |
| D5 | Automação | n8n self-hosted opcional | [x] | [ ] |
| D6 | Frontend | React + Vite + Tailwind + shadcn/ui | [x] | [ ] |
| D7 | Autenticação | Supabase Auth com JWT validado no backend | [x] | [ ] |
| D8 | Arquivos | Supabase Storage ou S3/MinIO | [x] | [ ] |
| D9 | Configuração | Preço, taxa e parâmetros no banco | [x] | [ ] |
| D10 | Regras | Classificação, território e desconto em código | [x] | [ ] |
| D11 | Hospedagem | Docker Compose em VPS ou PaaS | [x] | [ ] |
| D12 | Observabilidade | Pino + Sentry ou GlitchTip | [x] | [ ] |

## Decisões comerciais pendentes

Estas não são técnicas e precisam de resposta da operação antes do piloto.

| # | Pergunta | Resposta |
|---|---|---|
| 1 | A IA responde 24 horas ou apenas no horário comercial? | |
| 2 | O prazo da tabela promocional é recebimento na hora ou em um dia útil? | |
| 3 | O parcelamento em 12x é sem juros no checkout? | |
| 4 | Quem aprova novas versões de prompt? | |
| 5 | Qual o teto mensal de gasto com IA? | |
| 6 | Qual o prazo de retenção de conversas? | |
| 7 | Quem é o encarregado de dados (DPO)? | |

## Observações gerais

______________________________________________________________________

______________________________________________________________________

## Aprovação

Nome: ______________________________

Cargo: ______________________________

Data: ____ / ____ / ________

Assinatura: _________________________
