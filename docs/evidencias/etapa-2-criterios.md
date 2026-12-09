# Etapa 2 — Checklist de aceitação

Data: 2026-12-08. Evidências automatizadas: `npm test` com 50/50 testes aprovados; `npm run typecheck` e `npm run build` aprovados. O fluxo HTTP foi exercitado em `etapa-2-http.txt`.

## Critérios do plano

- [x] **R$ 9.999,99 classifica Ton; R$ 10.000,00 classifica Stone.** `tests/regras-comerciais.test.ts`, teste de classificação.
- [x] **Negócio não inaugurado usa faturamento projetado.** O projetado só é usado quando `negocioEmOperacao === false`; sem ele o lead permanece em qualificação com motivo `projetado_ausente`.
- [x] **Faixa de R$ 8.000 a R$ 12.000 mantém em qualificação.** Motivo `faixa_ambigua`, sem oferta.
- [x] **Faturamento ausente mantém `indefinido`.** Motivo `faturamento_ausente`, sem oferta.
- [x] **"Missão Velha", "missao velha" e "Missão Velha - CE" são reconhecidas.** Normalização de cidade e teste territorial.
- [x] **Fortaleza é `fora`; "Cidade Inventada" é `desconhecido` e pede confirmação.** Teste territorial puro e API.
- [x] **Nome repetido em outra UF exige confirmação de estado.** Bom Jesus/CE e Bom Jesus/RN retorna `municipio_ambiguo` e campo faltante `uf`.
- [x] **Cliente Stone com pedido de suporte vai ao canal oficial, sem funil.** Sem canal validado, a rota é `intervencao_humana`; não há oportunidade nem follow-up de vendas.
- [x] **Cliente Ton que quer Stone segue o fluxo Stone com território.** O perfil é calculado pelo faturamento e a marca do fluxo é validada pelo território; a rota comercial é preservada.
- [x] **Cliente existente não é rebaixado a lead novo.** O mesmo telefone normalizado atualiza o lead; `tipo_cliente` e intenção são registrados; suporte não abre novo funil.
- [x] **Transição proibida é rejeitada.** `validarTransicao` e endpoint devolvem 422 para `novo -> vendido` e outras transições fora da máquina de estados.

## Requisitos adicionais da Etapa 2

- [x] Limite de classificação lido de `configuracoes.classificacao.limite_stone` em cada avaliação.
- [x] Faixa contraditória (`mínimo > máximo` ou informado fora da faixa) permanece em qualificação e é marcada como contraditória.
- [x] Reclassificação durante a conversa preserva histórico em `classificacoes_comerciais`; reclassificação manual exige justificativa.
- [x] Reclassificação cancela ações comerciais pendentes e invalida oportunidade Stone quando o novo perfil deixa de ser Stone.
- [x] Oportunidades Stone usam `lead_id` único e atualização idempotente; não há duplicidade.
- [x] Funis Ton e Stone validam estágios, transições, motivos de perda/encerramento e próxima ação permitida.
- [x] Contrato de IA separa fatos extraídos de decisões; campos como `perfil`, `estagio` e `canal` enviados pela IA são ignorados.
- [x] `taxas_snapshots` preserva os dados efetivamente usados; o endpoint é idempotente por hash da taxa.
- [x] Telefone é normalizado para dígitos com DDI 55 quando aplicável.

## O que permanece pendente por decisão comercial

- A planilha oficial de taxas continua necessária para conferir os 20 casos da calculadora.
- O link do banco de currículos e os valores definitivos de desconto, parcelamento e cadência continuam parametrizáveis e pendentes.
- Não foram criadas integrações reais com OpenAI, WhatsApp, CRM ou Supabase Storage nesta etapa.
- A execução real do Docker Compose, o CI no GitHub e a autenticação real pelo Supabase continuam pendências registradas, sem bloquear o desenvolvimento local.

## Comandos de verificação

```bash
npm test
npm run typecheck
npm run build
```

Saídas: `docs/evidencias/etapa-2-testes.txt`, `docs/evidencias/etapa-2-build.txt` e `docs/evidencias/etapa-2-http.txt`.
