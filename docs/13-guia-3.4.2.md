# Guia de atualização e homologação — versão 3.4.2

Este guia atualiza uma instalação 3.4.1 para a 3.4.2. A 3.4.2 é uma revisão corretiva do validador de links comerciais e da continuidade após confirmações afirmativas. Ela não publica prompts, não troca o modelo, não cria migration e não inicia a Etapa 4.

## 1. Antes de atualizar

Faça backup da base e preserve o ZIP da 3.4.1. A revisão não apaga dados e não altera o esquema.

```bash
pg_dump "$DATABASE_URL" > backup-3.4.1.sql
git status
git log --oneline -1
```

O repositório deve estar limpo antes de aplicar o pacote. Se a instalação usa Docker Compose, pare API e worker durante a troca do código.

```bash
docker compose down
```

## 2. Aplicar o código

Extraia o ZIP da 3.4.2 sobre a instalação 3.4.1 ou faça o checkout do commit entregue. Instale as dependências e rode as verificações.

```bash
npm ci
npm test
npm run typecheck
npm run build
```

Não é necessário rodar `npm run db:migrate` por causa da 3.4.2: não há migration nova. O comando continua seguro se você o executar, porque as migrations existentes são idempotentes. O seed não é necessário para a correção e não deve ser usado para reativar condições ou publicar o V3.

## 3. Conferir a condição e o link

No painel, abra **Maria Clara → Condições V3**. As condições V3 não ficam no Catálogo; essa é a correção de documentação incluída nesta versão. A condição precisa estar publicada, vigente na data do atendimento e vinculada a um produto Ton ativo.

O link de contratação deve ser colado exatamente como o checkout da Ton o forneceu, com todos os parâmetros. A 3.4.2 compara a URL completa. Alterar `utm_campaign`, trocar o cupom do parâmetro `redirect` ou acrescentar um parâmetro faz o link deixar de ser autorizado. Isso é intencional: o link apresentado ao cliente precisa ser o mesmo que a operação aprovou.

Não remova parâmetros para “facilitar” a validação. Se o checkout gerar parâmetros diferentes a cada sessão, pare a homologação e defina com a operação uma política de parâmetros permitidos antes de alterar o código.

## 4. Testar no laboratório

Abra **Laboratório**, crie uma sessão com o conjunto V3 em modo simulado e envie:

```text
Oi, quero uma máquina.
Tenho uma padaria no Crato.
Vendo uns 5 mil por mês no cartão.
Quero sim.
```

Com uma condição de teste de R$ 194,88, 25%, 12x e um link complexo publicado, a última resposta deve apresentar R$ 194,88, 25%, R$ 146,16, 12x e o link inteiro. O painel **inspecionar** deve mostrar `consultar_preco_publico` e `obter_link_ton` sem erro, `respostasRejeitadas: 0`, `bloqueios: []` e `respostaSegura: não`.

Confira no texto final que o link contém `fbp`, `utm_source`, `utm_campaign` e o `redirect` codificado. Não deve aparecer `[cartão removido]` dentro da URL.

Repita com “Pode mandar.” e “Manda aí.” para confirmar as variantes de confirmação. Depois teste um telefone não autorizado fora da URL: ele deve continuar bloqueado. Teste também um link com `utm_campaign` alterado: ele deve continuar rejeitado como `link_nao_autorizado`.

## 5. Subir a aplicação

Sem Docker:

```bash
NODE_ENV=production npm start
```

Com Docker Compose, o procedimento é o mesmo da 3.4:

```bash
sh scripts/preparar-compose.sh
docker compose up --build -d
docker compose ps
```

O `api` executa migrations, seed e administrador no `ENTRYPOINT`. O `worker` usa `SKIP_SETUP=true`. O worker é necessário para expirar reservas e enfileirar follow-up; ele não envia WhatsApp nesta versão.

Confirme a versão no rodapé do painel: `v3.4.2 · etapa 3.4.2 · correção do validador de links comerciais`.

## 6. Checklist de homologação

| Item | Como conferir |
|---|---|
| Suíte completa | `npm test` termina com 179/179 |
| Typecheck | `npm run typecheck` termina com EXIT=0 |
| Build | `npm run build` termina com EXIT=0 |
| Link complexo | A resposta final contém a URL inteira, com todos os parâmetros |
| Falso telefone | A resposta não contém `contato_nao_autorizado` por causa da URL |
| Falso cartão | A URL não contém `[cartão removido]` |
| Parâmetro alterado | Link com `utm_campaign` diferente é rejeitado |
| Link não autorizado | Domínio ou caminho fora da lista continua bloqueado |
| Telefone real | Número não autorizado fora da URL continua bloqueado |
| Dados sensíveis | CPF, cartão, CVV e senha fora da URL continuam mascarados |
| Confirmação | “Quero sim”, “Pode mandar” e “Manda aí” apresentam a condição |
| Repetição | A agente não repete a pergunta anterior depois da confirmação |
| Localização | Condições V3 aparecem em **Maria Clara → Condições V3**, não no Catálogo |
| Fonte V3 | Preço e link vêm da mesma condição publicada e vigente |
| Segurança | Nenhum CPF completo, cartão, CVV, senha ou token nos logs |
| Prompts | V2 preservado; V3 continua em rascunho |

## 7. O que fazer se o link ainda for rejeitado

Verifique primeiro se o link salvo na condição é idêntico ao link que a ferramenta devolveu. A comparação é exata para query e fragmento. Um espaço, um parâmetro a mais, um parâmetro a menos ou uma codificação diferente já bastam para rejeitar.

No painel **inspecionar**, veja `respostasRejeitadas` e os problemas do validador. `contato_nao_autorizado` indica um telefone fora da URL ou um padrão numérico que ainda precisa de análise. `link_nao_autorizado` indica que a URL completa não corresponde à condição.

Não contorne o bloqueio editando o prompt ou removendo parâmetros do link. Corrija a condição ou a autorização, com registro de quem alterou e por quê.

## 8. Rollback

Se a homologação falhar, pare API e worker e volte ao commit da 3.4.1. A 3.4.2 não alterou o banco, portanto não é necessário restaurar o backup só por causa do código. Restaure o backup se alguma condição ou configuração tiver sido alterada durante o teste e você precisar voltar ao estado anterior.

Se o V3 tiver sido publicado durante a homologação, inative a versão no painel antes de voltar o código. Não remova tabelas, condições ou ofertas sem autorização.

## 9. Limitações desta entrega

A validação foi feita com o provedor simulado, sem chave real da OpenAI. A qualidade do GPT-4.1 Mini em produção não foi medida. A execução real do Docker Compose, o CI no GitHub, a autenticação Supabase, a conferência da calculadora com a planilha oficial e os valores oficiais de taxas, links, prazos e Pix continuam pendentes. A Etapa 4 não foi iniciada.

A autorização de link é exata. Se a operação usar links com parâmetros voláteis, será necessário definir uma política específica antes de ampliar a comparação.
