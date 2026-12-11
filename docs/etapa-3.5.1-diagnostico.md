# Diagnóstico da Etapa 3.5.1 — correção da homologação automatizada

## 1. Sintoma

Ao iniciar uma bateria em **Laboratório → homologação automatizada**, a API recusava a requisição com HTTP 422:

```json
{
  "type": "urn:maria-clara:validacao",
  "title": "Dados inválidos",
  "status": 422,
  "detail": "Unrecognized key(s) in object: 'categoria'"
}
```

O erro aparecia antes de qualquer chamada à IA. Nenhuma execução era criada.

## 2. Causa raiz

O formulário da 3.5.0 mantinha uma única categoria em `form.categoria` (singular) e montava o corpo assim:

```ts
corpo: {
  ...form,
  categorias: form.modalidade === 'personalizado' && form.categoria ? [form.categoria] : [],
  cenarios: form.modalidade === 'personalizado'
    ? form.cenarios.split(/[,\s]+/).map((item) => item.trim()).filter(Boolean) : [],
  conjuntoVersaoId: form.conjuntoVersaoId || null,
  promptVersaoId: form.promptVersaoId || null,
}
```

O `...form` levava `categoria` para a API. O schema `configuracaoSchema` em `apps/api/src/routes/homologacao.ts` é `.strict()` e só aceita `categorias` (plural). A validação tipada funcionou como projetada; o frontend enviava um campo que o contrato não previa.

O problema não era o schema nem a regra de negócio. Era a ausência de uma fronteira explícita entre o estado da tela e o contrato HTTP.

## 3. Correção aplicada

**Payload explícito.** A montagem foi extraída para `apps/web/src/pages/homologacao-payload.ts` (`montarPayloadHomologacao`). O payload é campo a campo, com `categorias` (array), `cenarios` (array de IDs), modelos, limites, orçamento e IDs opcionais convertidos para `null`. Não há mais espalhamento do formulário.

**Validação local antes do POST.** `validarFormularioHomologacao` devolve mensagens em português para nome curto, cenários ausentes, menos de 3 ou mais de 120 chamadas por cenário, orçamento inválido, turnos e repetições fora da faixa.

**Schema estrito preservado.** A API continua rejeitando `categoria` e qualquer campo desconhecido. A correção foi no cliente, não um relaxamento da validação.

## 4. Seletores em vez de UUIDs

A 3.5.0 pedia “ID do conjunto V3” e “ID da versão de prompt”. A 3.5.1 criou `GET /api/v1/homologacao/opcoes`, que devolve:

- prompts cadastrados, com todas as versões e o indicador `ativa`;
- conjuntos ativos, com código, nome, versão, `publicado` e quantidade de blocos;
- a versão histórica ou em rascunho continua listada para comparação.

Na tela, o administrador escolhe:

- **V2 — blocos ativos** (padrão);
- **V3 — inteligência comercial v1 · rascunho · 6 blocos**;
- qualquer conjunto/versão futura que esteja ativo;
- uma substituição opcional de bloco de prompt, com versões ativas e históricas.

A tela mostra “usando v3_comercial v1 (rascunho)” e “nenhum rascunho é publicado por iniciar a bateria”. O padrão voltou a ser V2; o V3 só é usado quando o administrador o seleciona.

## 5. Versão exata registrada

`POST /api/v1/homologacao/execucoes` grava na configuração da execução:

- `versaoPrompt` (por exemplo, `v3_comercial v1`);
- `conjuntoCodigo`, `conjuntoVersao`, `conjuntoPublicado`;
- `promptNome`, `promptVersaoNumero`, `promptAtivo`;
- `versaoSistema` (`3.5.1`), `versaoRubrica` (`3.5.0`, versão da rubrica de avaliação).

A execução de teste mockada registrou `v3_comercial v1`, `conjuntoPublicado=false`, `promptNome=base`, `promptVersaoNumero=1`, `promptAtivo=true`. Nenhuma publicação foi feita.

## 6. Limites e orçamento

**“Máx. chamadas” é por cenário, não por turno nem por execução.** O total estimado é:

```text
cenários × repetições × máx. chamadas por cenário
```

O padrão subiu de 20 para 40 por cenário, suficiente para 10 cenários (rápido), 30 (intermediário) e 100 (completo) sem transformar o limite em gargalo. A faixa aceita é 3 a 120.

Cada chamada contabilizada é:

- **Maria Clara**: extração de fatos, resposta principal, retentativas de validação e continuações de ferramenta do turno (`uso.chamadasModelo`);
- **cliente simulado**: uma chamada por turno;
- **ferramentas**: cada ferramenta executada (`uso.chamadasFerramenta`), sem contar a pseudo-ferramenta de extração;
- **auditor**: uma chamada ao final, se o limite e o orçamento permitirem.

O diagnóstico do cenário registra `chamadas`, `chamadasMaria`, `chamadasCliente`, `chamadasFerramenta`, `chamadasAuditor`, `maxChamadas`, `limiteChamadasAtingido`, `orcamentoAtingido`, `orcamentoMaximo` e `custoAntesDaAuditoria`. A tela mostra “chamadas deste cenário: 4 / 8 · maria 2 · cliente 1 · ferramentas 0 · auditor 1”.

O orçamento é verificado antes de cada turno, depois do turno da Maria Clara e antes da auditoria. O valor é uma estimativa por tokens, não o faturamento da OpenAI. O limite é por cenário e também é aplicado dentro do turno: `processarTurno` recebe o saldo restante em `limiteChamadasTotais` e interrompe extração, resposta, retentativas, continuações e ferramentas antes de ultrapassá-lo. Cliente e auditor têm uma chamada reservada cada; `tests/homologacao-351.test.ts` cobre o teto rígido.

## 7. Estimativa antes do início

`POST /api/v1/homologacao/estimativa` calcula:

- cenários selecionados (modalidade, categorias e cenários);
- repetições;
- chamadas por cenário e chamadas totais;
- tokens de entrada com limite conservador de 4.000 por chamada;
- tokens de saída com o `ia.max_tokens_resposta` configurado;
- custo em **US$**, usando `ia.preco_entrada_por_milhao` e `ia.preco_saida_por_milhao`;
- fonte dos preços e limitação (“não inclui câmbio, impostos ou faturamento real da OpenAI”).

A tela recalcula com debounce de 250 ms e oferece “usar estimativa como orçamento (com 20% de margem)”. A moeda foi corrigida de `R$` para `US$` na tela, na exportação Markdown, nas unidades de configuração e no comentário do cálculo. Os valores antigos estavam rotulados em reais, embora os preços configurados sejam em dólares.

## 8. Teste real da interface

A interface foi aberta no navegador, autenticada com o administrador local e testada em:

1. carregamento do catálogo, das opções e das execuções;
2. modalidades rápido/intermediário/completo/personalizado;
3. categorias em checkboxes e cenários filtráveis;
4. conjunto V3 em rascunho e substituição de bloco de prompt;
5. estimativa em US$ e aplicação ao orçamento;
6. validação local de cenários vazios;
7. ausência de chave OpenAI, com mensagem em português;
8. execução mockada concluída, com conversa, auditoria, chamadas por papel e versão registrada.

Evidências em `docs/evidencias/etapa-3.5.1-interface-*.png` e `docs/evidencias/etapa-3.5.1-smoke.txt`.

## 9. O que o mock prova e o que não prova

O mock local responde à Responses API e permite medir o fluxo técnico: criação da sessão, processamento do turno, ferramentas, cliente simulado, auditor, persistência, custo e encerramento. A execução de 11/12/2026 aprovou 1/1 cenário com nota 8,00 e 5 chamadas (2 Maria, 1 cliente, 1 ferramenta, 1 auditor).

Isso **não** mede a qualidade comercial da Maria Clara. O mock devolve texto genérico e uma auditoria artificial; a aprovação é do encanamento, não da inteligência. A homologação comercial real continua pendente de orçamento autorizado e de uma chave OpenAI válida.
