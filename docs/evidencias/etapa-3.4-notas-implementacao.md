# Notas de implementação — Etapa 3.4 / V3

## Fontes externas (lidas integralmente)

- `/home/ubuntu/upload/LEIA_PRIMEIRO.md`
- `/home/ubuntu/upload/Especificacao_Tecnica_3.4.md`
- `/home/ubuntu/upload/Prompts_Maria_Clara_V3.md`
- `/home/ubuntu/upload/50_Cenarios_de_Testes.md`
- `/home/ubuntu/upload/Manual_Maria_Clara_V1.docx`

## Decisões comerciais preservadas

- Limite: abaixo de R$ 10 mil/mês em vendas no cartão = Ton; a partir de R$ 10 mil = Stone. Volume no cartão tem precedência sobre faturamento total.
- Território Stone: Crato, Barbalha, Jardim, Porteiras e Missão Velha (CE). Fora: canal oficial Stone; não desviar para Ton.
- Troca de Mercado Pago/PagSeguro/Cielo por máquina nossa é nova contratação/troca de concorrente, não suporte.
- Cliente Ton que quer outra máquina é compra adicional, não suporte; confirmar mesmo CPF sem pedir o número.
- Ton convencional: T3 Smart prioritária; T3 é primeira alternativa; 25% somente pelo link da equipe e vigente; até 12x; sem taxa espontânea.
- Ton pronta entrega: mesmo CPF, somente T3 Smart, cinco cidades, preço integral sem 25%/5%, Pix ou cartão até 12x, pagamento antecipado, sem dinheiro/pagamento na entrega, frete grátis, 1–5 dias úteis, pagamento à empresa.
- Stone: pré-venda; sem taxa, proposta ou checkout; WhatsApp ou visita; não confirmar visita/encaminhamento sem ferramenta.
- Suporte: Stone 0800 326 0506 (pendente de validação) ou WhatsApp Ton (pendente); não abrir chamado.
- Comprovante não confirma pagamento. Logística só após pagamento confirmado e reserva válida.
- Follow-up: 30 min, +2h, dia seguinte, +1 dia, +12h; horário comercial; pausa por resposta, opt-out, comprovante pendente, pagamento ou encaminhamento.
- Valores dos 50 cenários são fixtures fictícias: T3 Smart tabela R$ 190,40 / oferta R$ 142,80 / 12x R$ 11,90; T3 R$ 120,00 / R$ 90,00 / 12x R$ 7,50; pronta entrega Smart R$ 190,40 sem desconto.

## Incrementos

### A — inteligência, contexto e permissões

- `packages/core/src/comercial/v3.ts`: intenção V3, fluxo, contexto compacto, permissões independentes e exceção de qualificação.
- `packages/core/src/ia/prompts-v3.ts`: seis blocos exatos extraídos do arquivo V3.
- `supabase/migrations/0009_v3_fluxos_pedidos.sql`: conjuntos de prompt, condições por fluxo, pedidos, estoque, reservas, pagamentos, eventos, encaminhamentos e follow-up.
- `conjuntos_prompt` / `conjuntos_prompt_versoes`; V3 fica em rascunho até publicação explícita. V2 é o padrão.
- `sessoes_teste.conjunto_versao_id`.
- `inferirIntencaoV3`, `extrairVolumeCartao`, `montarContextoV3`, `permissoesV3`.
- Correção da inferência legada para não tratar troca de concorrente como suporte.
- `classificarFaturamento` usa volume no cartão antes do faturamento total.
- Prompt V3 não inclui guia/notas; identidade e inteligência permanentes; fluxo e negociação sob demanda.
- Testes a adicionar: intenção de troca, mesmo CPF, volume no cartão, permissões independentes, V3 draft e V2 preservado.

### B — catálogo e fluxos

- Ferramentas: `consultar_preco_publico`, `verificar_estoque`, `obter_link_ton`, `obter_link_aplicativo`, `criar_oportunidade_stone`, `consultar_visita`.
- Condições por fluxo em `condicoes_fluxo`; fixtures de teste explícitas, nunca exibidas como reais.
- Stone pré-venda sem proposta/taxa/checkout.
- Pronta entrega com preço integral, estoque confirmado e território local.
- Fixtures em testes, não no seed de produção.

### C — execução simulada, pedidos e follow-up

- `pedidos_diretos`, `reservas_estoque`, `pagamentos_pedido`, `eventos_comerciais`, `encaminhamentos`, `tarefas_followup`.
- Pedido: rascunho → dados_confirmados → aguardando_pagamento → comprovante_recebido/validacao_pendente → pago_confirmado → encaminhado_logistica.
- CPF somente hash/mascarado; endereço em JSONB; sem cartão/CVV/senha.
- Reserva transacional, expiração configurável, sem estoque negativo, idempotência.
- Confirmação de pagamento não é ferramenta livre do modelo.
- Worker pode gerar mensagem candidata em simulação; sem WhatsApp real.
- Testes de concorrência, idempotência, RLS e migration limpa.

## Pendências de homologação

- Valores e condições oficiais do catálogo, taxas após promoção, Pix Zero, garantias, bandeiras, prazos, links, canais, estoque e parcelamento direto.
- Homologação real com GPT-5.2/GPT-4.1 Mini e 50 cenários; não declarar qualidade comercial apenas por testes simulados.
- Publicação V3 somente por decisão explícita do proprietário.
- WhatsApp real, pagamentos reais, landing, CRM completo e Meta fora do escopo.

## Fechamento do Incremento C

O Incremento C foi commitado em `048db3f5aba4d795ac7a9a6f93cb741a0f007838`, depois do A (`7997acf`) e do B (`e4786c8`). Durante os testes foram corrigidos seis pontos: eventos comerciais na mesma transação do pedido; normalização de datas `date` devolvidas como `Date`; prioridade de correspondência exata no produto (T3 não seleciona T3 Smart); reconhecimento de “estou abrindo uma loja” na extração simulada; permissão de execução da pronta entrega condicionada a oferta e estoque; e transição `aguardando_pagamento → pago_confirmado` para confirmação manual do backoffice, sem tornar comprovante automático.

A suíte final tem **165/165 testes aprovados**, typecheck EXIT=0 e build EXIT=0. A bateria de 50 cenários gerou `docs/evidencias/cenarios-50-resultados.json` com 45 aprovados, 0 falhas e 5 não executados (17, 19, 20, 21 e 24). Os não executados exigem LLM real ou fixture comercial oficial; nenhum valor foi inventado para fechá-los.

O relatório final, o checklist, o guia e o diagnóstico estão em `etapa-3.4-relatorio-cenarios.md`, `etapa-3.4-checklist-homologacao.md`, `docs/13-guia-3.4.md` e `etapa-3.4-diagnostico.md`. A entrega é candidata à homologação; não há aprovação comercial automática, deploy, publicação V3, WhatsApp real ou pagamento real.
