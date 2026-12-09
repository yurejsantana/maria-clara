# Diagnóstico da Etapa 3.4 — Inteligência Comercial V3

**Data:** 2026-12-09  
**Base:** Etapa 3.3, commit `4b514fc`.  
**Natureza:** entrega candidata à homologação. Não é aprovação comercial automática.

## O que mudou

### A — Intenção, contexto e prompts

- Intenção V3 separada da intenção legada: aquisição inicial, troca de concorrente, compra adicional Ton, suporte, onboarding e desistência.
- Fluxos `ton_convencional`, `ton_adicional_pendente`, `ton_pronta_entrega`, `stone_pre_venda`, `stone_fora_territorio` e `suporte`.
- Contexto compacto com fatos, origem, objetivo pendente, perfil e território.
- Permissões independentes: informação geral, recomendação, preço público, oferta, link, execução e encaminhamento, cada uma com motivo de bloqueio.
- Seis blocos V3 exatos preservados; V2 continua disponível e permanece o conjunto padrão até publicação explícita.
- Correções: troca de concorrente não é suporte; compra adicional Ton não é venda convencional automática; volume no cartão precede faturamento total.

### B — Condições por fluxo e ferramentas

- Condições versionadas por fluxo, com vigência, território, links, Pix mascarado, frete, prazos, aplicativos e canais.
- Estoque local por produto, com reserva e disponibilidade.
- Ferramentas `consultar_preco_publico`, `verificar_estoque`, `obter_link_ton`, `obter_link_aplicativo`, `criar_oportunidade_stone` e `consultar_visita`.
- Stone é pré-venda: sem taxa, proposta ou checkout.
- Pronta entrega: T3 Smart, mesmo CPF, cinco cidades, preço integral, frete grátis, 1–5 dias úteis, Pix/cartão antecipado, sem dinheiro.
- API administrativa de condições e estoque; painel com aba “condições V3”.

### C — Pedidos, reservas, pagamentos e follow-up

- Tabelas `pedidos_diretos`, `reservas_estoque`, `pagamentos_pedido`, `eventos_comerciais`, `encaminhamentos` e `tarefas_followup`.
- Criação idempotente de pedido direto, com chave por sessão, CPF hash e CPF mascarado; endereço em JSONB; nenhum cartão/CVV/senha.
- Reserva transacional com bloqueio de linha, expiração configurável e estoque não negativo.
- Máquina de estados: `rascunho → dados_confirmados → aguardando_pagamento → comprovante_recebido/validacao_pendente → pago_confirmado → encaminhado_logistica`.
- Comprovante não confirma pagamento. Confirmação manual é exclusiva do backoffice, com auditoria e sem ferramenta exposta à IA.
- Logística só após pagamento confirmado e reserva válida; encaminhamento idempotente e simulado.
- Ferramentas de pedido restritas à sessão e ao fluxo de pronta entrega: criar, confirmar dados, obter instrução, registrar comprovante e encaminhar logística. Não existe ferramenta de confirmação de pagamento.
- Follow-up com cadência de 30 min, +2h, dia seguinte, +1 dia e +12h; horário comercial `America/Fortaleza`; pausa por resposta, opt-out, comprovante pendente, pagamento ou encaminhamento. O worker enfileira mensagem candidata em simulação, sem WhatsApp real.

## Correções encontradas durante os testes

1. **Eventos na mesma transação:** `registrarEventoComercial` abria outra conexão e violava a FK de pedido antes do commit. Passou a aceitar executor transacional.
2. **Datas de vigência:** o driver retorna `date` como `Date`; comparações com string ISO falhavam e bloqueavam ofertas publicadas. `dataISO` normaliza datas na avaliação e no adaptador.
3. **Modelo T3:** a busca por termo encontrava `T3 Smart` antes de `T3`. Passou a priorizar código/nome exatos.
4. **Extração simulada:** “estou abrindo uma loja” não marcava negócio em operação como falso. Regex corrigida.
5. **Permissão de execução:** pronta entrega passou a depender de oferta e estoque, permitindo a ferramenta de pedido sem liberar link ou pagamento.
6. **Confirmação manual:** a máquina permite `aguardando_pagamento → pago_confirmado` para o backoffice, sem tornar o comprovante automático.

7. **Grade de follow-up:** o fallback tinha apenas segunda-feira. Passou a usar segunda a sexta, 08:00–18:00, em `America/Fortaleza`, com sábado e domingo fechados; a grade continua configurável.

## Segurança e limites

- Nenhum deploy, publicação V3, WhatsApp real ou pagamento real foi executado.
- Não há chave OpenAI real neste ambiente; o modo simulado foi exercitado de ponta a ponta.
- A qualidade comercial não foi medida com LLM real. A bateria de 50 cenários é determinística/simulada e não substitui a homologação humana.
- Taxas promocionais, bandeiras, Pix Zero, prazos oficiais, links, canais e valores definitivos continuam pendentes de validação da operação.

## Resultado técnico

- Suíte: **165/165 testes aprovados**, incluindo os 45 cenários executados da bateria; 5 cenários ficaram marcados como não executados por dependerem de fixture oficial ou LLM real.
- Typecheck: EXIT=0.
- Build: EXIT=0.
- Migrations aplicadas: `0001`–`0009`.
