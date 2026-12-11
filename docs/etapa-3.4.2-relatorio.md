# Relatório da revisão corretiva 3.4.2

A revisão 3.4.2 corrige a falha impeditiva encontrada na homologação da 3.4.1: links Ton com parâmetros complexos deixam de ser confundidos com telefone ou cartão, são preservados integralmente e continuam sujeitos à autorização por URL completa. A suíte passou de 170 para 179 testes, todos aprovados. Typecheck e build retornam EXIT=0. A conversa obrigatória foi reproduzida no modo simulado e está registrada com respostas e retornos das ferramentas.

A qualidade comercial do GPT-4.1 Mini real continua sem medição. O que ficou comprovado é que o validador não bloqueia mais uma resposta correta por causa de números legítimos dentro do link, e que a confirmação “Quero sim” avança para a condição. A aprovação comercial depende da homologação da operação.

## Resultado da conversa obrigatória

A fixture de teste publica a T3 Smart com tabela de R$ 194,88, desconto de 25%, valor final de R$ 146,16, até 12 parcelas e o link abaixo. Nenhum desses valores é oficial da operação.

```text
https://ton.com.br/checkout/cart?userLag=tonmega_tier&userAnticipation=0&fbp=fb.1.1700000000000.1234567890123456789&utm_source=parceiro&utm_campaign=342&redirect=https%3A%2F%2Fton.com.br%2Fcheckout%3Fcupom%3DTON25
```

| Turno | Cliente | Resposta da Maria Clara |
|---|---|---|
| 1 | “Oi, quero uma máquina.” | Identifica-se como assistente virtual e pergunta se o cliente pensa em Ton, Stone ou os dois. |
| 2 | “Tenho uma padaria no Crato.” | Pergunta o faturamento mensal esperado. |
| 3 | “Vendo uns 5 mil por mês no cartão.” | Reconhece que o cliente já vende no cartão, recomenda a T3 Smart e oferece o valor e as formas de pagamento. |
| 4 | “Quero sim.” | Apresenta R$ 194,88 de tabela, 25% de desconto, R$ 146,16 final, até 12x e o link complexo. Pergunta se prefere Pix ou cartão. |

O último turno chamou `extrair_informacoes`, `consultar_preco_publico` e `obter_link_ton`, sem erro. O diagnóstico registrou perfil Ton, fluxo `ton_convencional`, oferta liberada, link liberado, `respostaSegura: não`, `bloqueios: []` e `respostasRejeitadas: 0`. A resposta contém o link inteiro, inclusive `fbp`, `utm_source`, `utm_campaign=342` e o `redirect` codificado. Não há `[cartão removido]` no texto entregue.

## Alterações por arquivo

| Arquivo | Alteração |
|---|---|
| `packages/core/src/ia/validacao.ts` | `normalizarUrl` inclui query e fragmento; novo `REGEX_URL`, `extrairUrls` e `textoConversacional`; validação de valores, contatos e recomendação roda sem URLs; telefone ganhou limites de dígito; mascaramento preserva URLs e mascara dados sensíveis apenas fora delas. |
| `apps/api/src/ia/provedor-simulado.ts` | `respostaComCondicao` centraliza a apresentação de tabela, desconto, final, parcelas e link; confirmações afirmativas avançam quando `contextoV3.objetivoPendente` contém `apresentar_condicao`. |
| `tests/validacao-links-342.test.ts` | Oito testes puros de link complexo, preservação, parâmetro alterado, telefone, CPF/cartão, link não autorizado e confirmações. |
| `tests/v3-regressao-342.test.ts` | Teste integrado da conversa com link complexo e “Quero sim.”. |
| `scripts/evidencia-3.4.2.ts` | Gera a transcrição reproduzível da conversa obrigatória no banco de teste. |
| `docs/13-guia-3.4.1.md` | Corrige a localização das condições V3: **Maria Clara → Condições V3**, não o Catálogo. |
| `package.json`, `package-lock.json` | Versão `3.4.2` e inclusão dos dois novos arquivos no `npm test`. |
| `apps/web/src/components/Layout.tsx` | Rodapé com `v3.4.2 · etapa 3.4.2 · correção do validador de links comerciais`. |

## Testes

A suíte final executou 179 testes, com 179 aprovados e nenhuma falha. O aumento de nove testes em relação à 3.4.1 vem de oito testes puros do validador e um teste integrado da conversa obrigatória.

| Verificação | Resultado | Evidência |
|---|---|---|
| `npm test` | 179/179 | `docs/evidencias/etapa-3.4.2-testes.txt` |
| `npm run typecheck` | EXIT=0 | `docs/evidencias/etapa-3.4.2-typecheck.txt` |
| `npm run build` | EXIT=0 | `docs/evidencias/etapa-3.4.2-build.txt` |
| Conversa obrigatória | Aprovada no modo simulado | `docs/evidencias/etapa-3.4.2-conversa.md` |
| Bateria de 50 cenários | 45 aprovados, 0 falhas, 5 não executados | `docs/evidencias/cenarios-50-resultados.json` |

Os cinco cenários não executados continuam sendo os que dependem de LLM real ou de fixture comercial oficial. A bateria é determinística e simulada; ela não representa uma avaliação humana da qualidade da conversa.

Os oito testes puros verificam: link complexo autorizado sem `contato_nao_autorizado`; URL preservada inteira, inclusive parâmetros codificados; alteração de `utm_campaign` rejeitada; telefone não autorizado fora da URL bloqueado; telefone autorizado permitido; CPF e cartão mascarados fora da URL; link não autorizado bloqueado; confirmações afirmativas apresentando a condição sem repetir a pergunta.

O teste integrado verifica a resposta final, os valores, o link completo, a fonte V3, o diagnóstico sem bloqueios e a ausência de respostas rejeitadas.

## O que a correção mudou no comportamento

Na Ton convencional, o cliente pode receber um link de checkout com parâmetros longos sem que a resposta seja substituída pela resposta segura. O link chega ao cliente exatamente como foi autorizado pela condição V3. Números de rastreamento, atribuição e campanha não são tratados como telefone, CPF ou cartão.

Depois da oferta, “Quero sim.”, “Pode mandar.”, “Sim.” e “Manda aí.” apresentam a condição. A agente não repete a pergunta anterior e não exige que o cliente diga “quanto custa” para receber o link.

A proteção de dados sensíveis continua ativa fora das URLs. Um CPF, cartão, CVV ou senha no texto conversacional continua mascarado na memória e nos logs. Um telefone não autorizado fora da URL continua bloqueando a resposta. Um link fora da lista continua bloqueado, e a comparação agora considera os parâmetros comerciais, não apenas domínio e caminho.

## O que não foi alterado

O modelo GPT-4.1 Mini não foi trocado. Os prompts comerciais V2 e V3 não foram reescritos. O V3 continua em rascunho e o V2 continua como padrão. Nenhuma versão foi publicada. Não houve migration nova, exclusão de dados, deploy, WhatsApp real ou pagamento real.

A arquitetura e a fonte de verdade do V3 continuam as mesmas: condições publicadas e vigentes em `condicoes_fluxo`, lidas por `consultar_preco_publico`, `obter_link_ton` e `recalcularAutorizacoes`. O catálogo tradicional continua disponível para o V2.

## Limitações e pendências

A validação foi feita com o provedor simulado e fixtures de teste. Não há chave real da OpenAI neste ambiente. A resposta do GPT-4.1 Mini pode variar em naturalidade, tamanho e sequência de perguntas; essa variação não foi medida. A homologação real continua necessária, especialmente com um link real da operação.

A comparação de links é exata para query e fragmento. Se o checkout da Ton passar a gerar parâmetros voláteis por sessão, a operação precisará definir uma política explícita de parâmetros permitidos; não se deve afrouxar a validação sem essa decisão.

A execução real do Docker Compose, o CI no GitHub, a autenticação pelo Supabase, a conferência da calculadora com a planilha oficial e a definição de taxas, links, prazos e Pix oficiais continuam pendentes. A Etapa 4 continua proibida. Nenhuma qualidade comercial foi declarada aprovada.
