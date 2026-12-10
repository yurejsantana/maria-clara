# Diagnóstico de causas da revisão 3.4.1

A baixa qualidade comercial da 3.4 não vinha de um único defeito. O percurso do turno tinha quatro quebras encadeadas: a recomendação não definia um produto padrão, a ferramenta de preço dependia de um modelo que o cliente não tinha informado, a permissão de preço era calculada antes da oferta e a autorização do validador só conhecia ofertas legadas. Cada quebra reforçava a seguinte. O resultado era uma agente que recomendava Ton, mas não conseguia apresentar a T3 Smart, pedia dados antes da hora e repetia perguntas.

A revisão corrigiu essas quebras sem trocar o modelo GPT-4.1 Mini, sem reescrever os prompts comerciais V3 e sem criar funcionalidade nova. A fonte de verdade do V3 passou a ser `condicoes_fluxo`. O catálogo tradicional continua no banco e continua atendendo o V2.

## O percurso do turno antes da correção

A mensagem entrava no laboratório, era extraída pelo provedor, atualizava a memória e disparava uma nova avaliação comercial. A avaliação calculava classificação, território, intenção, contexto V3 e permissões. O orquestrador montava o prompt, selecionava ferramentas, executava as planejadas e validava a resposta. O validador só aceitava preço, desconto e link que estivessem na lista de autorizações do turno.

O defeito estava na passagem entre essas etapas. A extração até reconhecia cidade e faturamento, mas a avaliação não transformava o perfil Ton em um produto recomendado. Sem produto, a permissão de preço ficava falsa. Sem permissão, o planejador não chamava a ferramenta. Quando a ferramenta era chamada por outro caminho, o termo do produto chegava vazio ou em um formato que a busca não reconhecia. Mesmo quando os valores voltavam, o validador não os encontrava na lista de autorizações, porque essa lista era montada apenas com ofertas legadas.

## Causa 1: “modelo Ton não encontrado” com a T3 Smart ativa

A ferramenta `consultar_preco_publico` exigia `produto` no schema. O planejador simulado só a incluía quando `estado.fatos.modelo` existia. Na conversa obrigatória, o cliente disse “quero uma máquina”, sem citar modelo. A ferramenta não entrava no plano ou entrava sem argumento. Em `executarFerramenta`, a busca recebia `undefined`, não encontrava produto e lançava `modelo Ton não encontrado`.

Havia uma segunda falha no mesmo ponto. O normalizador local de produto não removia underscore. O código `t3_smart` não casava com o nome “T3 Smart” quando o termo vinha do catálogo ou de uma chamada anterior. A normalização foi movida para `apps/api/src/produto-util.ts`, que remove underscores, barras, parênteses e palavras genéricas como “ton”, “maquininha” e “modelo”. A busca também aceita ID, nome exato, código exato e correspondência por palavras.

A correção tem três partes. O serviço comercial passou a calcular `produtoSugerido`, com T3 Smart como padrão para perfil Ton. O schema da ferramenta deixou de exigir `produto`. O orquestrador usa `estado.fatos.modelo ?? estado.avaliacao.produtoSugerido?.nome`. A ferramenta ainda tenta o produto sugerido quando o argumento recebido não resolve. Assim, a T3 Smart é encontrada mesmo quando o cliente não repete o modelo.

O teste de regressão verifica a chamada real, não apenas a permissão. Ele confirma que os argumentos enviados contêm “T3 Smart”, que o retorno traz tabela, desconto, valor final, parcelas e fonte `condicao_v3`, e que a resposta final apresenta os quatro valores e o link.

## Causa 2: oferta autorizada com preço proibido

A função `permissoesV3` calculava `precoPublico` antes de calcular `oferta`. O preço exigia `produtoSolicitado` preenchido. A oferta exigia `precoConfigurado`, mas não exigia link. Isso produzia combinações contraditórias: oferta liberada, preço bloqueado; ou preço liberado sem condição vigente. O prompt recebia a restrição “não informe preço” ao mesmo tempo em que a oferta estava autorizada.

A ordem foi invertida. Primeiro a função decide se há oferta: perfil Ton, fluxo convencional, preço e link vigentes, ou a exceção comercial já existente. Depois decide o preço público. Se a oferta foi autorizada, o preço correspondente também é liberado. A pronta entrega continua sem liberar o preço convencional, porque é outro fluxo e outra condição. O perfil Stone continua sem preço Ton.

As restrições do turno passaram a distinguir três situações. Com oferta e preço liberados, a instrução manda apresentar tabela, desconto, valor final e parcelas retornados pela ferramenta, sem pedir autorização ao cliente. Com apenas preço público, manda apresentar a tabela sem desconto, oferta ou link. Sem nenhum dos dois, mantém o bloqueio. Isso elimina a contradição entre “oferta liberada” e “não fale de preço”.

O link deixou de exigir estágio `em_negociacao` ou `aguardando_pagamento`. A condição V3 já é validada por publicação, vigência e produto. O laboratório não avança o funil sozinho; exigir um estágio que o próprio teste não alcança impedia o envio do link justamente no turno em que o cliente pediu preço.

## Causa 3: a T3 Smart não era recomendada sem o cliente repetir o modelo

O perfil Ton era calculado corretamente, mas `produtoSolicitado` recebia apenas `fatos.modelo`. A recomendação padrão existia no discurso comercial, não no estado do turno. A agente não tinha como saber que deveria consultar a T3 Smart quando o cliente dizia apenas “quero uma máquina”.

`AvaliacaoComercial` passou a carregar `produtoSugerido`, com ID, código e nome. A regra é restrita ao fluxo Ton convencional e ao perfil Ton. O primeiro candidato é o produto ativo de código `t3_smart`; se ele não existir, o primeiro produto ativo da marca Ton. O campo aparece no diagnóstico do laboratório e é usado pelo planejador, pela ferramenta de preço e pelo contexto do prompt.

A recomendação continua sendo uma sugestão determinística do backend. A IA pode explicá-la e conduzir a conversa, mas não escolhe outro produto nem altera a condição. O modelo explícito continua tendo precedência: “quero uma T3 Smart” usa o produto informado; se o termo não resolver, cai na sugestão.

## Causa 4: duas fontes de preço no mesmo fluxo

O V3 já gravava condições em `condicoes_fluxo`, com versão, publicação, vigência, desconto, parcelas, links e estoque. A leitura, porém, ainda consultava `ofertas` em quatro pontos: `consultar_preco_publico`, `obter_link_ton`, `consultar_ofertas_e_taxas` e `recalcularAutorizacoes`. O preço podia vir de uma oferta antiga enquanto o link vinha de uma condição nova, ou o contrário. A autorização do validador podia não conter os valores que a ferramenta acabara de devolver.

A fonte do V3 passou a ser exclusivamente `condicoes_fluxo`. `listarCondicoesVigentes(hoje)` retorna uma linha por fluxo e produto: a última versão publicada cuja vigência cobre a data. Versões anteriores ficam no histórico e não participam da decisão. `consultar_preco_publico` lê a condição convencional do produto; `obter_link_ton` lê o link da mesma condição; `consultar_ofertas_e_taxas` devolve `fonte: condicoes_fluxo_v3` e não mistura ofertas legadas. `recalcularAutorizacoes` monta a lista a partir dessas mesmas condições.

A duplicidade entre catálogo tradicional e condições V3 foi tratada por separação de conjuntos, não por exclusão. Ofertas, taxas e cupons legados continuam disponíveis para o V2. O V3 não os consulta. Nenhum registro foi apagado, desativado ou migrado à força. A migration 0009 continua sendo a única estrutura nova; não foi necessária migration adicional para a 3.4.1.

## Causa 5: comportamentos que pareciam decisão comercial, mas eram falha de permissão

Pedir CPF ou CNPJ antes do preço, pedir autorização repetidamente, não responder preço e repetir benefícios tinham a mesma origem: a resposta segura substituía a resposta comercial quando o validador bloqueava um valor que a ferramenta havia devolvido. Como o preço não estava autorizado, a agente desviava para qualificação, pedia confirmação ou repetia o benefício já explicado.

Com a autorização corrigida, o caminho normal passou a ser: responder à pergunta, apresentar a condição e fazer uma única pergunta de meio de pagamento. As restrições também ficaram explícitas. Na Ton convencional, a agente não pede CPF, CNPJ, endereço ou dados cadastrais antes do preço; esses dados só entram na pronta entrega, depois da decisão de compra. A instrução de “não peça autorização ao cliente para informar preço” remove o comportamento de pedir confirmação para algo que o backend já liberou.

A pendência de faturamento também era artificial. `decidirIntencao` sempre incluía `faturamento` em `camposFaltantes`, mesmo quando o cliente já tinha informado faturamento, volume de cartão ou faturamento total. A entrada ganhou `faturamentoConhecido`, preenchido pelo serviço comercial. A pendência só aparece quando nenhum desses dados existe.

## Causa 6: “no pix” e “no cartão” tratados como objeção ou dado sensível

A detecção de objeção rodava sobre o texto inteiro. Palavras de meio de pagamento podiam acionar o bloco de objeções ou confundir a leitura do estágio. A função `detectarObjecao` passou a remover “no pix”, “no cartão”, “no crédito”, “no débito”, “parcelado” e “boleto” antes de procurar uma objeção real. “Prefiro pagar no pix” deixou de ser objeção; “está caro” continua sendo.

Durante a geração da evidência da conversa obrigatória apareceu um segundo falso positivo, que os testes anteriores não cobriam. O simulador tratava qualquer menção a “cartão” como pedido de dado sensível. A frase “Vendo uns 5 mil por mês no cartão” recebia uma resposta sobre senha e número de cartão, em vez de avançar. O gatilho foi restringido a senha, CVV, PIN, número do cartão, dados do cartão ou cartão seguido de quatro dígitos. A resposta após o volume passou a reconhecer que o cliente já vende no cartão e a oferecer o valor da T3 Smart. A regressão agora verifica essa terceira resposta, não apenas o turno final.

## Causa 7: tela branca na aba Ofertas

A aba formatava `vigenciaInicio` e `vigenciaFim` com `new Date(`${valor}T12:00:00`)`. Quando a API devolvia `null`, a string virava `nullT12:00:00`. Quando devolvia um ISO completo, virava `2026-12-09T00:00:00.000ZT12:00:00`. Os dois casos produziam `Invalid Date`; `Intl.DateTimeFormat.format` lançava `RangeError: Invalid time value` e derrubava a página.

O parser `apps/web/src/lib/datas.ts` trata ausência, string vazia, `YYYY-MM-DD`, ISO completo e data inválida. Data simples é interpretada ao meio-dia local para evitar deslocamento de fuso. Data inválida mostra o texto original truncado, sem lançar exceção. O teste `tests/web-datas.test.ts` cobre os quatro casos.

## Causa 8: o botão “inspecionar” não mostrava o que prometia

O painel lateral mostrava fatos, perfil, território, funil, permissões e tokens. Faltavam o contexto V3, as restrições determinísticas, os motivos de bloqueio, os argumentos e o retorno das ferramentas. O componente usava `resultado ?? argumentos`, então mostrava um ou outro. Erros ficavam escondidos. O selo de oferta lia `avaliacao.podeApresentarOferta`, um campo antigo, em vez de `permissoes.podeApresentarOferta`. A versão exibia “V2” quando o diagnóstico não tinha o campo novo.

O painel agora mostra o turno selecionado com destaque, o contexto V3, a intenção V3, o objetivo pendente, os motivos declarados, as instruções do turno e os blocos do prompt. Cada ferramenta abre argumentos, retorno e erro em áreas separadas. O botão “voltar ao último turno” desfaz a seleção. O botão “inspecionar” tem borda e estado pressionado, para não parecer um link decorativo.

## O que foi preservado

O modelo GPT-4.1 Mini continua o mesmo. Os prompts V2 e V3 não foram reescritos. O V3 continua em rascunho e o V2 continua como conjunto padrão. Nenhuma versão foi publicada. As regras comerciais continuam determinísticas: limite de R$ 10 mil por mês no cartão, território das cinco cidades, T3 Smart prioritária, 25% apenas com link oficial vigente, até 12x, pronta entrega com mesmo CPF e Stone sem proposta ou checkout.

Não houve deploy, envio de WhatsApp, pagamento real, contratação de serviço ou início da Etapa 4. A bateria de 50 cenários continua sendo uma simulação determinística; ela não mede a qualidade do GPT-4.1 Mini real.

## Evidência da correção

A suíte completa passou em 170/170 testes. Typecheck e build retornam EXIT=0. A conversa obrigatória foi reproduzida em `docs/evidencias/etapa-3.4.1-conversa.md`, com as quatro mensagens, a resposta final, o diagnóstico e os retornos de `extrair_informacoes`, `consultar_preco_publico` e `obter_link_ton`. A resposta final contém R$ 191,88, 25%, R$ 143,91, 12x e o link de teste.

Essa evidência demonstra que o caminho técnico funciona no modo simulado. Ela não demonstra que o GPT-4.1 Mini produz a mesma qualidade em produção. A homologação real continua sendo a condição para aprovar a qualidade comercial.
