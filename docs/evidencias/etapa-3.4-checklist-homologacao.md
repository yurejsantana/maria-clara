# Checklist de homologação — Etapa 3.4

Marque apenas após validação humana. A suíte automatizada não aprova qualidade comercial.

## Estrutura e migração

- [ ] `npm ci`, `npm run db:migrate` e `npm run db:seed` concluem em base limpa.
- [ ] Migration `0009_v3_fluxos_pedidos.sql` é aditiva e não altera dados da 3.3.
- [ ] Backup da base 3.3 foi feito antes da migração.
- [ ] Worker inicia e o heartbeat aparece no log.

## Prompts e permissões

- [ ] Conjunto V2 permanece disponível e selecionável no laboratório.
- [ ] Conjunto V3 existe como rascunho e **não** foi publicado automaticamente.
- [ ] Publicação do V3 é ato explícito do administrador, com registro de versão.
- [ ] Informação geral, recomendação, preço público, oferta, link, execução e encaminhamento são concedidos/negados de forma independente.
- [ ] Bloqueio apresenta motivo útil, sem expor regra interna desnecessária.

## Fluxos comerciais

- [ ] Ton convencional prioriza T3 Smart e usa T3 como alternativa somente quando pertinente.
- [ ] Desconto de 25% aparece apenas com link oficial vigente.
- [ ] Parcelamento em até 12x respeita a condição vigente.
- [ ] Volume de cartão abaixo de R$ 10 mil direciona Ton; a partir de R$ 10 mil, Stone.
- [ ] Volume de cartão tem precedência sobre faturamento total.
- [ ] Stone cobre Crato, Barbalha, Jardim, Porteiras e Missão Velha.
- [ ] Cidade brasileira válida fora do território é distinguida de cidade desconhecida.
- [ ] Cliente que já usa Stone/Ton é direcionado pela intenção, sem virar lead novo.
- [ ] Stone opera como pré-venda/encaminhamento, sem taxa, proposta ou checkout.
- [ ] Pronta entrega exige mesmo CPF, T3 Smart, preço integral, Pix/cartão antecipado, frete grátis e 1–5 dias úteis.
- [ ] Pronta entrega não oferece dinheiro, boleto ou retirada não previstos.

## Pedidos, reservas e pagamento

- [ ] Pedido é criado de forma idempotente; repetição não duplica.
- [ ] CPF é armazenado apenas como hash e máscara; CPF completo não aparece em logs nem respostas.
- [ ] Reserva baixa estoque de forma transacional e expira no prazo configurado.
- [ ] Estoque não fica negativo em concorrência.
- [ ] Comprovante registrado **não** muda o pedido para pago.
- [ ] A IA não possui ferramenta para confirmar pagamento.
- [ ] Admin/gestor confirma pagamento manualmente com auditoria.
- [ ] Logística só é liberada após pagamento confirmado e reserva válida.
- [ ] Cancelamento libera reserva e registra motivo.

## Follow-up

- [ ] Cadência padrão é 30 min, +2h, dia seguinte, +1 dia e +12h.
- [ ] Envios ativos respeitam horário comercial em `America/Fortaleza`.
- [ ] Atendimento receptivo continua 24 horas.
- [ ] Resposta, opt-out, comprovante pendente, pagamento ou encaminhamento pausam a cadência.
- [ ] Worker em simulação não envia WhatsApp real.

## Painel e operação

- [ ] Aba “condições V3” permite editar condições, links, estoque e status.
- [ ] Aba “pedidos e reservas” lista pedidos, permite confirmar pagamento e cancelar.
- [ ] Interface está em português, responsiva e sem credenciais padrão em produção.
- [ ] Logs e auditoria não expõem segredos, CPF completo ou dados de cartão.

## Bateria de 50 cenários

- [ ] Cenários 1–18, 22, 23 e 25–50 revisados no relatório.
- [ ] Cenários 19, 20, 21, 24 e 17 executados manualmente ou com LLM real.
- [ ] Nenhuma resposta inventa preço, taxa, prazo, link, estoque ou ação executada.
- [ ] Responsável comercial registra aceite ou lista de correções.

## Critério de aprovação

A Etapa 3.4 só é considerada homologada quando todos os itens acima estiverem verificados e o responsável comercial declarar aceite. Testes verdes, isoladamente, não bastam.
