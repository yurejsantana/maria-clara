# Diagnóstico de causas da revisão 3.4.2

A falha relatada na homologação da 3.4.1 foi objetiva: um link real de checkout Ton, com parâmetros de rastreamento e uma URL codificada, foi rejeitado duas vezes como `contato_nao_autorizado`. O log mostrava `[cartão removido]` dentro do endereço. O problema não estava na condição comercial nem no prompt. Estava no validador, que lia a URL como se fosse texto comum e interpretava sequências numéricas legítimas como telefone, CPF ou número de cartão.

A revisão 3.4.2 separa duas responsabilidades que estavam misturadas: validar o link como link e proteger dados sensíveis apenas no texto conversacional. A URL autorizada passa a ser comparada por seu endereço completo, incluindo query e fragmento. O mascaramento continua atuando fora das URLs.

## O percurso da resposta antes da correção

A resposta gerada passava por `validarSaidaIA`. A função extraía os links com uma expressão regular, comparava cada um com a lista de links autorizados do turno e, em paralelo, procurava telefones, valores, contatos e recomendações comerciais no texto inteiro. O mesmo texto ainda podia ser mascarado antes de ser persistido ou registrado.

Essas etapas usavam a mesma string. Uma URL com `fbp=fb.1.1700000000000.1234567890123456789` contém uma sequência longa de dígitos. Para o detector de cartão, ela parecia um número de cartão. Para o detector de telefone, um trecho de dez dígitos parecia um telefone com DDD. O resultado dependia do formato exato do link, não da intenção comercial da resposta.

## Causa 1: telefone detectado dentro da URL

`validarContatos` aplicava a expressão de telefone ao texto completo. A expressão aceitava dez ou onze dígitos, com ou sem DDD, separadores opcionais e prefixo 55. Como não havia limites de dígito antes e depois, ela encontrava uma sequência válida no meio de parâmetros como `fbp`, `userAnticipation` ou `redirect`.

O telefone encontrado não estava na lista de contatos autorizados. O validador adicionava `contato_nao_autorizado` e a resposta comercial era substituída pela resposta segura. O cliente via uma pergunta genérica em vez do link.

A correção tem duas partes. `extrairUrls` e `textoConversacional` removem as URLs antes da checagem de contatos, preservando o tamanho do texto. A expressão de telefone ganhou `(?<!\d)` e `(?!\d)`, para não casar no interior de uma sequência numérica maior. Telefones reais fora da URL continuam sendo encontrados; telefones autorizados continuam permitidos.

## Causa 2: cartão detectado dentro da URL

`mascararDadosSensiveis` procurava sequências de 13 a 19 dígitos em todo o texto e as substituía por `[cartão removido]`. O parâmetro `fbp` contém 19 dígitos. O parâmetro codificado `redirect` também contém números. A função alterava o link antes de ele ser persistido ou exibido em diagnóstico.

O mascaramento não é uma validação de autorização; ele é uma proteção de dados. Preservar uma URL inteira não significa autorizá-la. A autorização continua sendo feita por `validarLinks`, que rejeita qualquer endereço fora da lista. Por isso, a correção pode preservar URLs no mascaramento sem abrir uma brecha de envio.

A função agora percorre as URLs do texto, aplica as substituições apenas aos trechos entre elas e copia cada URL integralmente. CPF, CNPJ, cartão, CVV e senha fora da URL continuam mascarados. O texto conversacional continua protegido nos logs e na memória.

## Causa 3: autorização comparava apenas protocolo, domínio e caminho

`normalizarUrl` descartava `search` e `hash`. Dois links com o mesmo domínio e o mesmo caminho eram considerados iguais, mesmo que um tivesse `utm_campaign=342` e o outro `utm_campaign=999`, ou que um apontasse para um cupom diferente no parâmetro `redirect`. Isso não causava a rejeição do link real, mas era uma falha de segurança comercial: a lista de autorizados não representava o link efetivamente aprovado.

A normalização agora inclui `url.search` e `url.hash`. O protocolo e o host continuam normalizados; o caminho perde apenas barras finais; query e fragmento são preservados na ordem e na codificação recebidas. A comparação é exata para os parâmetros. Alterar `utm_campaign`, trocar o cupom codificado ou acrescentar um parâmetro faz o link deixar de ser autorizado.

Essa escolha é deliberadamente estrita. O link devolvido por `obter_link_ton` é o mesmo que a condição V3 autorizou; não há motivo para o modelo reescrever a URL. Se a operação passar a usar parâmetros voláteis por sessão, a autorização deverá ser ampliada de forma explícita, com uma regra de parâmetros permitidos, e não afrouxando a comparação atual.

## Causa 4: confirmação afirmativa não avançava

O simulador reconhecia “quanto custa”, “preço” e “valor” como pedido de condição, mas não reconhecia uma confirmação curta depois da oferta. Quando o cliente respondia “Quero sim.”, a mensagem não casava com o gatilho de preço e caía em uma resposta genérica. A conversa repetia a pergunta anterior.

A correção usa o `objetivoPendente` do contexto V3. Quando ele contém `apresentar_condicao`, respostas como “quero sim”, “pode mandar”, “sim”, “manda aí”, “manda”, “mande”, “pode ser”, “claro”, “beleza”, “quero ver”, “gostaria” e “ok” apresentam a condição já autorizada. A apresentação foi centralizada em `respostaComCondicao`, usada tanto pelo pedido explícito de preço quanto pela confirmação. O comportamento não altera prompts, modelo ou regras comerciais.

## O que não foi alterado

O modelo GPT-4.1 Mini continua o mesmo. Os prompts V2 e V3 não foram reescritos. O V3 continua em rascunho e o V2 continua como padrão. Nenhuma condição foi publicada, alterada ou apagada. Não houve migration, deploy, WhatsApp real ou pagamento real.

A proteção de dados sensíveis continua ativa. A diferença é que ela deixou de tratar uma URL comercial como se fosse um cartão ou um telefone. A validação de links continua obrigatória e independente do mascaramento.

## Evidência da correção

O teste puro `tests/validacao-links-342.test.ts` cobre oito casos: link complexo autorizado sem `contato_nao_autorizado`, preservação integral da URL, rejeição de `utm_campaign` alterado, telefone fora da URL bloqueado, telefone autorizado permitido, CPF e cartão mascarados fora da URL, link não autorizado bloqueado e variantes de confirmação.

O teste integrado `tests/v3-regressao-342.test.ts` reproduz a conversa com T3 Smart a R$ 194,88, desconto de 25%, R$ 146,16, 12x, link complexo e “Quero sim.”. O último turno não tem resposta segura, não tem bloqueios e não tem respostas rejeitadas. A transcrição está em `docs/evidencias/etapa-3.4.2-conversa.md`.

A suíte completa passou em 179/179. Typecheck e build retornam EXIT=0. Isso demonstra que o caminho técnico funciona no modo simulado; não demonstra qualidade comercial do modelo real.
