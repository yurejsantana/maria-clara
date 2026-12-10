# Guia de atualização e homologação — versão 3.4.1

Este guia atualiza uma instalação 3.4 para a 3.4.1. A 3.4.1 é uma revisão corretiva da inteligência comercial. Ela não publica prompts, não troca o modelo, não cria migration e não inicia a Etapa 4.

## 1. Antes de atualizar

Faça backup da base e preserve o ZIP da 3.4. A revisão não apaga dados e não altera o esquema.

```bash
pg_dump "$DATABASE_URL" > backup-3.4.sql
git status
git log --oneline -1
```

O repositório deve estar limpo antes de aplicar o pacote. Se a instalação usa Docker Compose, pare API e worker durante a troca do código.

```bash
docker compose down
```

## 2. Aplicar o código

Extraia o ZIP da 3.4.1 sobre a instalação 3.4 ou faça o checkout do commit entregue. Instale as dependências e rode a verificação.

```bash
npm ci
npm test
npm run typecheck
npm run build
```

Não é necessário rodar `npm run db:migrate` por causa da 3.4.1: não há migration nova. O comando continua seguro se você o executar, porque as migrations existentes são idempotentes. O seed não é necessário para a correção e não deve ser usado para reativar condições ou publicar o V3.

## 3. Conferir a fonte de verdade do V3

No painel, abra **Catálogo** e confira as condições da aba **condições V3**. O V3 lê preço, desconto, parcelas e link de `condicoes_fluxo`. A condição precisa estar publicada, vigente na data do atendimento e vinculada a um produto Ton ativo.

A última versão publicada por fluxo e produto é a que vale. Versões antigas permanecem no histórico. Ofertas, taxas e cupons da aba tradicional continuam existindo para o V2 e não são usados pelo V3.

Se a T3 Smart não aparecer no laboratório, verifique nesta ordem: produto `t3_smart` ativo, condição `ton_convencional` publicada, vigência cobrindo hoje e valor de tabela preenchido. A condição de pronta entrega é separada e não libera o preço convencional.

## 4. Testar no laboratório

Abra **Laboratório**, crie uma sessão com o conjunto V3 em modo simulado e envie:

```text
Oi, quero uma máquina.
Tenho uma padaria no Crato.
Vendo uns 5 mil por mês no cartão.
Quanto custa?
```

Com uma condição de teste de R$ 191,88, 25%, 12x e link publicado, a última resposta deve apresentar R$ 191,88, 25%, R$ 143,91, 12x e o link. O painel **inspecionar** deve mostrar `consultar_preco_publico` com argumento `T3 Smart`, retorno `valorFinal: 143.91` e fonte `condicao_v3`. O diagnóstico deve mostrar fluxo `ton_convencional`, oferta, preço e link liberados e nenhuma pendência.

Repita com “quero uma máquina T3 Smart” para confirmar o modelo explícito. O resultado deve usar a mesma condição.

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

Confirme a versão no rodapé do painel: `v3.4.1 · etapa 3.4.1 · revisão corretiva da inteligência comercial`.

## 6. Checklist de homologação

| Item | Como conferir |
|---|---|
| Suíte completa | `npm test` termina com 170/170 |
| Typecheck | `npm run typecheck` termina com EXIT=0 |
| Build | `npm run build` termina com EXIT=0 |
| Conversa obrigatória | Os quatro valores e o link aparecem na resposta final |
| Modelo explícito | T3 Smart informada usa a mesma condição |
| Ferramenta de preço | Argumento e retorno visíveis no painel, sem erro |
| Fonte V3 | Retorno com `fonte: condicao_v3` e ofertas V3 sem ID legado |
| Pendências | Nenhuma pendência de faturamento após o volume no cartão |
| CPF antes do preço | A resposta não pede CPF, CNPJ ou endereço na Ton convencional |
| “No pix” | Não aciona o bloco de objeções nem resposta de dado sensível |
| Catálogo | Aba Ofertas abre com data nula, simples e ISO |
| Laboratório | Turno selecionado, argumentos, retorno, erro, motivos e restrições visíveis |
| Segurança | Nenhum CPF completo, cartão, CVV, senha ou token nos logs |
| Prompts | V2 preservado; V3 continua em rascunho |

## 7. O que fazer se a resposta não apresentar preço

Verifique primeiro a condição V3, não o prompt. A ordem de diagnóstico é: produto ativo, condição publicada, vigência, valor de tabela, link, perfil Ton e território. O painel **inspecionar** mostra o motivo de cada bloqueio em `permissoes.v3.motivos`.

Se `consultar_preco_publico` retornar `condicao_v3_nao_publicada`, a condição não existe, está vencida ou não é a versão vigente. Se retornar `modelo Ton não encontrado`, confira o nome e o código do produto. Se o valor voltar na ferramenta mas não na resposta, veja `respostasRejeitadas` e os bloqueios do validador.

Não contorne o bloqueio editando o prompt. O preço precisa vir de uma condição publicada e vigente.

## 8. Rollback

Se a homologação falhar, pare API e worker e volte ao commit da 3.4. A 3.4.1 não alterou o banco, portanto não é necessário restaurar o backup só por causa do código. Restaure o backup se alguma condição ou configuração tiver sido alterada durante o teste e você precisar voltar ao estado anterior.

Se o V3 tiver sido publicado durante a homologação, inative a versão no painel antes de voltar o código. Não remova tabelas, condições ou ofertas sem autorização.

## 9. Limitações desta entrega

A validação foi feita com o provedor simulado, sem chave real da OpenAI. A qualidade do GPT-4.1 Mini em produção não foi medida. A execução real do Docker Compose, o CI no GitHub, a autenticação Supabase, a conferência da calculadora com a planilha oficial e os valores oficiais de taxas, links, prazos e Pix continuam pendentes. A Etapa 4 não foi iniciada.
