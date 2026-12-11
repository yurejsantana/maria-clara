# Relatório da Etapa 3.5 — versão 3.5.0

Base: 3.4.2, commit `b6b8ffa`. A 3.5 é uma revisão comercial e de homologação, não uma reescrita. A arquitetura modular, o catálogo, as taxas, os pedidos, o worker, a autenticação e o isolamento existentes foram preservados. Nenhum deploy, publicação de prompt, troca automática de modelo, integração real de WhatsApp, pagamento real ou início da Etapa 4 foi realizado.

## O que mudou

**Intenção e link.** `inferirIntencaoCompra` separa interesse de intenção. `permissoesV3` exige intenção confirmada para `link` e `execucao`; `podeRecomendar` é independente de `oferta`. Pedido direto de link, compra/fechamento/contratação e confirmação curta contextualizada autorizam; preço, “quero saber mais”, “gostei”, “vou pensar” e “quero conhecer as condições” não. A URL continua sendo devolvida somente pela ferramenta.

**Marcas e Stone.** Marca mencionada, desejada e atual são separadas. Stone fora do território recebe orientação ao canal oficial, sem oportunidade local, oferta Ton, visita prometida ou preço. O 0800 326 0506 foi cadastrado como pendente, inativo e sem validação; a classificação é `encaminhamento`.

**Produto, mídia e parcelamento.** `consultar_produtos` devolve até três mídias oficiais. O Laboratório e a homologação renderizam partes e imagens em bolhas separadas, com quebra de URL longa. `calcularParcelamento` calcula juros, parcela, total e diferença de arredondamento; o preço devolve parcelas disponíveis e o validador autoriza cada valor. Não se presume 12x sem juros.

**Objeções e continuidade.** A memória persiste produto recomendado, produtos apresentados, objeções, tentativas, orçamento e última proposta. O prompt 3.5 orienta defender valor e parcela antes de alternativas T3 Smart → T3 → T2 → T1, sem reiniciar a T3 Smart nem inventar condições.

**Canais.** A migration 0010 cria campos de finalidade/contexto/prioridade, histórico e RLS; a 0011 reclassifica o 0800 como encaminhamento. A UI **Maria Clara → Canais oficiais** permite CRUD, ativação/inativação, exclusão e histórico. Canal ativo exige contato e data de validação.

**Prompts V3.** Os blocos foram revisados para a versão 3.5: identidade “Maria Clara, especialista virtual da Stone Cariri”, naturalidade, uma pergunta por vez, sem bordões, link só após confirmação, mídia oficial, parcelamento real, alternativas de objeção e Stone fora. `garantirConjuntoV3` cria uma nova versão de rascunho quando o conteúdo muda, preservando a anterior; nada é publicado.

**Homologação.** Foram criados 100 cenários versionados em 11 categorias, rubrica 3.5.0 com 13 competências, verificações determinísticas, executor com cliente/Maria Clara/auditor, persistência, retomada, pausa/cancelamento, reexecução de reprovados, comparação, exportação JSON/CSV/Markdown, diagnóstico de causas e painel em **Laboratório → homologação automatizada**.

## Arquivos principais

| Arquivo | Conteúdo |
|---|---|
| `packages/core/src/comercial/v3.ts` | intenção, marcas, permissões, link |
| `packages/core/src/dinheiro.ts` | parcelamento determinístico |
| `packages/core/src/comercial/ia.ts`, `packages/core/src/ia/memoria.ts` | fatos e memória ampliados |
| `packages/core/src/ia/validacao.ts`, `tipos.ts` | `podeRecomendar` e validação |
| `packages/core/src/ia/ferramentas.ts` | canais por contexto |
| `packages/core/src/ia/prompts-v3.ts` | prompt 3.5 em rascunho |
| `apps/api/src/ia/servico.ts` | preço/parcelas, mídias, canais, intenção |
| `apps/api/src/comercial/servico.ts` | fatos/permissões |
| `apps/api/src/homologacao/servico.ts` | executor e retomada |
| `apps/api/src/routes/homologacao.ts` | rotas, comparação, exportação e diagnóstico |
| `packages/db/src/repos/homologacao.ts` | persistência |
| `packages/db/src/repos/comercial.ts` | CRUD/auditoria de canais |
| `packages/db/src/repos/inteligencia.ts` | nova versão de rascunho V3 |
| `supabase/migrations/0010...`, `0011...` | esquema aditivo |
| `apps/web/src/pages/Homologacao.tsx` | painel |
| `apps/web/src/pages/Laboratorio.tsx`, `Inteligencia.tsx` | abas, bolhas e canais |
| `tests/v35.test.ts` | testes 3.5 |
| `scripts/gerar-cenarios-35.mjs` | geração/proveniência da bateria |

## Evidências técnicas

| Verificação | Resultado | Arquivo |
|---|---|---|
| `npm test` | 190/190 | `docs/evidencias/etapa-3.5-testes.txt` |
| `npm run typecheck` | EXIT=0 | `docs/evidencias/etapa-3.5-typecheck.txt` |
| `npm run build` | EXIT=0 | `docs/evidencias/etapa-3.5-build.txt` |
| Migrations 0010/0011 | aplicadas no banco de teste | `docs/evidencias/etapa-3.5-migrations.txt` |
| Seed V3 | versão 1 em rascunho, seis blocos; nenhuma publicação | `docs/evidencias/etapa-3.5-seed.txt` |
| Smoke HTTP | login, catálogo 100/11, rubrica 3.5.0, recusa sem chave | `docs/evidencias/etapa-3.5-smoke.txt` |
| Bateria 50 simulada | 45 aprovados, 0 falhas, 5 não executados | `docs/evidencias/cenarios-50-resultados.json` |

A suíte cobre os 179 testes anteriores mais 11 testes 3.5. As falhas antigas de expectativa foram corrigidas para o novo contrato, sem reduzir critérios: onde o teste espera link, o cliente pede o link ou declara compra.

## Homologação real

O ambiente possui integração OpenAI configurável, mas a variável `OPENAI_API_KEY` está vazia nesta execução; o motor recusa iniciar com 422, como registrado no smoke. A bateria completa de 100 cenários **não foi executada** nesta entrega por ausência de chave utilizável e de orçamento explicitamente autorizado. Portanto:

- a qualidade comercial da Maria Clara real **não está declarada aprovada**;
- não há comparação V2 × V3 medida em modelo real;
- a aprovação técnica (suíte/typecheck/build) é separada da homologação funcional/comercial;
- a produção continua não autorizada.

Quando a operação autorizar o orçamento, abra **Laboratório → homologação automatizada**, escolha a modalidade completa, revise o custo estimado e inicie. O resultado fica persistido e pode ser comparado com a linha de base.

## Limitações e pendências

- Confirmar o 0800 326 0506 antes de ativá-lo; ele está inativo e sem validação.
- Revisar humanamente as conversas e o diagnóstico; o auditor é IA.
- Separar preço por modelo/papel no custo estimado, se desejado.
- A execução é sequencial e não usa fila distribuída nesta versão.
- A bateria real completa e a decisão de publicar o prompt 3.5 dependem de autorização e revisão da operação.
- Não iniciar a Etapa 4.
