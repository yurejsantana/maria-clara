# Relatório da revisão corretiva 3.4.1

A revisão 3.4.1 corrigiu o caminho técnico que impedia a T3 Smart de ser recomendada e apresentada sem o cliente repetir o modelo. A suíte completa passou de 165 para 170 testes, todos aprovados. Typecheck e build também passam. A conversa obrigatória foi reproduzida no modo simulado e está registrada com as respostas e os retornos das ferramentas.

A qualidade comercial do GPT-4.1 Mini real continua sem medição. O que ficou comprovado é que as regras, permissões, ferramentas e o validador não bloqueiam mais uma resposta correta quando a condição V3 está publicada e vigente. A aprovação comercial depende da homologação da operação.

## Resultado da conversa obrigatória

A fixture de teste publica a T3 Smart com tabela de R$ 191,88, desconto de 25%, valor final de R$ 143,91, até 12 parcelas e link `https://ton.com.br/checkout/t3-smart-341`. Nenhum desses valores é oficial da operação.

| Turno | Cliente | Resposta da Maria Clara |
|---|---|---|
| 1 | “Oi, quero uma máquina.” | Identifica-se como assistente virtual e pergunta se o cliente pensa em Ton, Stone ou os dois. |
| 2 | “Tenho uma padaria no Crato.” | Pergunta o faturamento mensal esperado. |
| 3 | “Vendo uns 5 mil por mês no cartão.” | Reconhece que o cliente já vende no cartão, recomenda a T3 Smart e oferece o valor e as formas de pagamento. |
| 4 | “Quanto custa?” | Apresenta R$ 191,88 de tabela, 25% de desconto, R$ 143,91 final, até 12x e o link. Pergunta se prefere Pix ou cartão. |

O último turno chamou `extrair_informacoes`, `consultar_preco_publico` e `obter_link_ton`, sem erro. A ferramenta de preço recebeu `produto: "T3 Smart"`, mesmo o cliente não tendo repetido o modelo. O retorno trouxe `valorTabela: 191.88`, `descontoPercentual: 25`, `valorFinal: 143.91`, `parcelasMax: 12` e fonte `condicao_v3`. O link veio da mesma condição. O diagnóstico registrou perfil Ton, fluxo `ton_convencional`, oferta liberada, preço público liberado, link liberado e nenhuma pendência.

O teste também cobre o modelo explícito. Na conversa “quero uma máquina T3 Smart”, a ferramenta usa o mesmo produto e a mesma condição V3, sem misturar oferta legada.

## Alterações por arquivo

| Arquivo | Alteração |
|---|---|
| `packages/core/src/comercial/v3.ts` | Extração de volume no cartão com “por mês” entre o valor e o meio de pagamento; oferta calculada antes do preço; oferta convencional exige preço e link; preço público não é liberado na pronta entrega; link não exige mais estágio de funil. |
| `packages/core/src/comercial/intencao.ts` | `faturamentoConhecido` remove a pendência de faturamento quando o dado já existe. |
| `packages/core/src/ia/ferramentas.ts` | `consultar_preco_publico` deixa de exigir `produto`; sem argumento, usa a recomendação padrão. |
| `packages/core/src/ia/prompt.ts` | Meios de pagamento são removidos antes da detecção de objeção; “no pix” e “no cartão” não acionam o bloco de objeções. |
| `packages/db/src/repos/v3.ts` | `listarCondicoesVigentes(hoje)` retorna a última versão publicada e vigente por fluxo e produto. |
| `apps/api/src/produto-util.ts` | Normalização compartilhada de produto, com remoção de underscore e palavras genéricas, busca por ID, nome, código e palavras. |
| `apps/api/src/comercial/servico.ts` | `produtoSugerido` com T3 Smart para perfil Ton; `produtoSolicitado` usa modelo explícito ou sugestão; preço e link do V3 vêm de `condicoes_fluxo`; `faturamentoConhecido` alimenta a intenção. |
| `apps/api/src/ia/servico.ts` | Planejador chama preço e link com o produto sugerido; ferramenta de preço lê condição V3 e devolve tabela, desconto, final, parcelas e link; ofertas e taxas V3 vêm só de condições; autorizações incluem os tokens da condição; restrições orientam apresentar preço, não pedir CPF antes e avançar para pagamento; diagnóstico inclui contexto V3 e restrições. |
| `apps/api/src/ia/provedor-simulado.ts` | Reconhece “quanto custa”, apresenta valores e link retornados, extrai cidade em “padaria no Crato”, evita pontuação colada ao link, reconhece volume no cartão e deixa de tratar “no cartão” como dado sensível. |
| `apps/web/src/lib/datas.ts` | Parser tolerante para `null`, `YYYY-MM-DD`, ISO completo e data inválida. |
| `apps/web/src/pages/Catalogo.tsx` | Aba Ofertas usa o parser e não lança `RangeError`. |
| `apps/web/src/pages/Laboratorio.tsx` | Turno selecionado destacado, botão “inspecionar” visível, argumentos e retorno separados, erros exibidos, contexto V3, motivos, restrições, versões e respostas rejeitadas. |
| `apps/web/src/components/Layout.tsx` | Rodapé com `v3.4.1 · etapa 3.4.1 · revisão corretiva da inteligência comercial`. |
| `package.json`, `package-lock.json` | Versão `3.4.1`. |
| `tests/v3-regressao-341.test.ts` | Fluxo obrigatório e modelo explícito, com verificação de resposta, ferramentas, valores, link, fonte V3, diagnóstico e terceiro turno. |
| `tests/web-datas.test.ts` | Parser de datas do catálogo. |
| `tests/v3.test.ts` | Extração de “5 mil por mês no cartão” e “no pix” como preferência, não objeção. |
| `tests/v3-fluxos.test.ts` | Oferta autorizada atualizada para a nova regra de link vigente. |
| `scripts/evidencia-3.4.1.ts` | Gera a transcrição reproduzível da conversa obrigatória no banco de teste. |

## Testes

A suíte final executou 170 testes, com 170 aprovados e nenhuma falha. O aumento de cinco testes em relação à 3.4 vem de dois testes de regressão da conversa obrigatória, um teste do parser de datas e dois testes puros de extração e objeção.

| Verificação | Resultado | Evidência |
|---|---|---|
| `npm test` | 170/170 | `docs/evidencias/etapa-3.4.1-testes.txt` |
| `npm run typecheck` | EXIT=0 | `docs/evidencias/etapa-3.4.1-typecheck.txt` |
| `npm run build` | EXIT=0 | `docs/evidencias/etapa-3.4.1-build.txt` |
| Conversa obrigatória | Aprovada | `docs/evidencias/etapa-3.4.1-conversa.md` |
| Bateria de 50 cenários | 45 aprovados, 0 falhas, 5 não executados | `docs/evidencias/cenarios-50-resultados.json` |

Os cinco cenários não executados continuam sendo os que dependem de LLM real ou de fixture comercial oficial. A bateria é determinística e simulada; ela não representa uma avaliação humana da qualidade da conversa.

## O que a correção mudou no comportamento

Quando a condição V3 está publicada e vigente, o cliente com perfil Ton recebe a T3 Smart como recomendação padrão. Ele não precisa repetir o modelo. A agente pode apresentar tabela, desconto, valor final, parcelas e link sem pedir autorização ao cliente. A resposta comercial deixa de ser substituída por uma resposta segura.

Na Ton convencional, a agente não pede CPF, CNPJ, endereço ou dados cadastrais antes do preço. A pronta entrega continua exigindo os dados e o mesmo CPF, porque é outro fluxo. Stone continua sem preço, proposta ou checkout Ton.

A pendência de faturamento desaparece quando o cliente já informou faturamento, volume de cartão ou faturamento total. “No pix” e “no cartão” são lidos como meio de pagamento. A resposta após o volume reconhece o que o cliente disse e avança, em vez de repetir a pergunta sobre vender no cartão.

## O que não foi alterado

O modelo GPT-4.1 Mini não foi trocado. Os prompts comerciais V2 e V3 não foram reescritos. O V3 continua em rascunho e o V2 continua como padrão. Nenhuma versão foi publicada. Não houve migration nova, exclusão de dados, deploy, WhatsApp real ou pagamento real.

O catálogo tradicional continua no banco e continua disponível para o V2. A separação é por conjunto: V2 usa ofertas legadas; V3 usa `condicoes_fluxo`. Não há mistura silenciosa de preços, descontos ou links entre os dois.

## Limitações e pendências

A validação foi feita com o provedor simulado e com fixtures de teste. Não há chave real da OpenAI neste ambiente. A resposta do GPT-4.1 Mini pode variar em naturalidade, tamanho e sequência de perguntas; essa variação não foi medida.

A execução real do Docker Compose, o CI no GitHub, a autenticação pelo Supabase, a conferência da calculadora com a planilha oficial e a definição de taxas, links, prazos e Pix oficiais continuam pendentes. A Etapa 4 continua proibida. Nenhuma qualidade comercial foi declarada aprovada.
