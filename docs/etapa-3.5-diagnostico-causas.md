# Diagnóstico de causas da Etapa 3.5

A investigação partiu dos sintomas da homologação 3.4.2 e da especificação da 3.5. O problema não estava em uma única camada: havia regras comerciais corretas no discurso, mas permissões amplas demais no código, dados insuficientes na memória, ferramentas que não devolviam o que o prompt precisava e uma bateria de testes que ainda esperava o contrato antigo.

## 1. Link liberado cedo demais

**Causa.** `permissoesV3` tratava oferta e link como a mesma decisão. Se o cliente fosse elegível e houvesse link configurado, `link` ficava verdadeiro mesmo sem compra declarada. O validador e a ferramenta `obter_link_ton` obedeciam a essa permissão. “Quero sim” após uma pergunta sobre preço também era lido como confirmação ampla.

**Correção.** `inferirIntencaoCompra` separa interesse de intenção. Pedido direto de link, compra/fechamento/contratação explícita e confirmação curta contextualizada autorizam; “quero saber mais”, preço, taxas, “gostei”, “vou pensar” e “quero conhecer as condições” não. `permissoesV3.link` e `execucao` passaram a exigir `intencaoCompraConfirmada`. A pergunta anterior é considerada para confirmações curtas. A ferramenta continua sendo a única fonte de URL; o modelo não recebe URL antes da autorização.

**Evidência.** `tests/v35.test.ts` cobre os exemplos permitidos e proibidos e o teste integrado de link; a suíte 3.4.2 foi atualizada para pedir o link explicitamente quando espera URL.

## 2. Marcas confundidas

**Causa.** A inferência podia tratar “quero conhecer as condições da Stone” como se o cliente já usasse Stone, porque interesse e uso compartilhavam o mesmo campo.

**Correção.** `marcaMencionada`, `marcaDesejada` e `marcaAtual` são separadas. Só declarações como “já tenho”, “uso”, “estou com” ou “minha maquininha é” inferem marca atual. A marca desejada aceita expressões de interesse sem virar uso. Stone fora do território não é encaminhada para Ton e não cria oportunidade local.

**Evidência.** Testes unitários de marcas e os cenários de Stone fora do território da bateria de 100.

## 3. Preço sem parcelamento real

**Causa.** A ferramenta devolvia tabela, desconto, final e `parcelasMax`, mas não o valor de cada parcela, o total parcelado, juros e diferença de arredondamento. O prompt podia citar 12x sem saber se havia juros. O simulador, ao crescer o retorno, também podia receber JSON truncado no contexto e cair em respostas genéricas.

**Correção.** `calcularParcelamento` usa `Decimal`, juros simples, arredondamento `ROUND_HALF_UP`, total, parcela, valor parcelado e diferença. `consultar_preco_publico` devolve `parcelasDisponiveis`, `jurosPercentual`, `parcelasMax` e valores; `recalcularAutorizacoes` autoriza cada parcela, total e `Nx`. O limite de serialização do preço no prompt foi ampliado para preservar o JSON completo. A resposta só pode dizer “12x sem juros” quando o backend confirmar juros zero.

**Evidência.** Teste de R$ 146,16 em 12x = R$ 12,18; teste de R$ 100 em 3x com 10% = R$ 36,67, total R$ 110,00 e diferença R$ 0,01. O teste integrado de preço voltou a apresentar 194,88 / 25% / 146,16 / 12x.

## 4. Produto e mídia desconectados

**Causa.** `consultar_produtos` devolvia dados textuais, mas não as mídias oficiais; o Laboratório já tinha suporte a `partes`, porém as bolhas ficavam visualmente coladas e URLs longas estouravam.

**Correção.** A ferramenta devolve até três mídias oficiais por produto; `processarTurno` acumula as mídias do turno e persiste em `mensagens_teste.midias`. O Laboratório e a homologação renderizam cada parte como bolha separada, com `overflow-wrap:anywhere`, e as imagens como bloco próprio. O proxy `/media` foi adicionado ao Vite.

## 5. Objeções sem continuidade

**Causa.** O contexto não persistia produto recomendado, produtos apresentados, objeções, tentativas, orçamento e última proposta. A cada turno a agente podia recomeçar pela T3 Smart.

**Correção.** A memória ganhou esses campos. O prompt 3.5 orienta reconhecer a objeção, defender a T3 Smart e explorar a parcela; se persistir, seguir T3 Smart → T3 → T2 → T1, respeitando orçamento/modelo. Não perguntar débito/crédito quando a objeção é o preço da máquina; não afirmar que a T3 Smart é a única opção econômica; modelo sem condição vigente não recebe preço/link inventado.

## 6. Stone fora do território e canais

**Causa.** O validador tratava a orientação legítima ao canal oficial como `oferta_incompativel`. Não havia CRUD de canais; o 0800 era um número conhecido pela operação, mas não confirmado administrativamente.

**Correção.** `podeRecomendar` é separado de `oferta`; o fluxo `stone_fora_territorio` pode recomendar atendimento sem ofertar Ton. `consultar_canais_oficiais` filtra marca, contexto, finalidade e prioridade. A migration 0010 cria histórico/auditoria e o 0800 como inativo/sem validação; a 0011 o classifica como `encaminhamento`. A UI **Maria Clara → Canais oficiais** permite administrar sem código e exige contato + data de validação para ativar.

## 7. Ausência de medição comercial

**Causa.** A suíte técnica testava regras com simulador, mas não media a qualidade da Maria Clara real em cenários comerciais. A bateria de 50 cenários não era suficiente para a 3.5 e não tinha rubrica independente.

**Correção.** O motor de homologação usa o fluxo real, três papéis, 100 cenários, rubrica 3.5.0, verificações determinísticas, orçamento, persistência, retomada, comparação e diagnóstico. A bateria completa não é iniciada sem orçamento autorizado; o resultado é uma medição, não uma declaração de produção.

## 8. Efeitos nos testes antigos

Seis testes da 3.4.2 esperavam link sem intenção ou pronta entrega com execução sem confirmação. Eles foram atualizados para o novo contrato: quando o link é esperado, o cliente pede o link ou declara compra; a pronta entrega com compra explícita pode liberar o link direto quando configurado. Nenhum teste foi enfraquecido para aceitar resposta sem fonte.
