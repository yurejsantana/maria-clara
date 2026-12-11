# Guia de atualização, uso e rollback — versão 3.5.0

Este guia atualiza uma instalação 3.4.2 (`b6b8ffa`) para a 3.5.0. A versão corrige a jornada comercial, separa interesse de intenção de compra, bloqueia o link até a confirmação, melhora produto/mídia/parcelamento/objeções, corrige Stone fora do território, cria administração de canais e entrega o motor de homologação. Ela não publica prompts V3, não troca o modelo principal, não faz deploy e não inicia a Etapa 4.

## 1. Antes de atualizar

Faça backup do banco e preserve o ZIP/commit da 3.4.2. A atualização é aditiva; não há `drop table`, exclusão de dados ou reativação automática de oferta/canal.

```bash
pg_dump "$DATABASE_URL" > backup-3.4.2.sql
git status
git log --oneline -1
```

Se a instalação usa Docker Compose, pare os serviços durante a troca do código.

```bash
docker compose down
```

## 2. Aplicar o código e as migrations

Extraia o ZIP sobre a instalação ou faça checkout do commit entregue. Depois:

```bash
npm ci
npm run db:migrate
npm test
npm run typecheck
npm run build
```

As migrations novas são `0010_v3_5_homologacao_canais.sql` e `0011_v3_5_canal_encaminhamento.sql`. A 0010 amplia o enum de canais, cria campos de finalidade/contexto/prioridade, histórico, mídias de mensagens e as duas tabelas de homologação. A 0011 reclassifica o 0800 como `encaminhamento`; ele continua inativo e sem `validado_em`.

O seed é idempotente e pode ser executado para garantir prompts e configurações, mas não publique o V3. Ele cria uma nova versão de rascunho do conjunto V3 quando o conteúdo dos blocos muda; a versão anterior permanece no histórico.

```bash
npm run db:seed
```

## 3. Configurar canais oficiais

Abra **Maria Clara → Canais oficiais**. A tela permite criar, editar, ativar, inativar e excluir canais com marca, nome, tipo, finalidade, telefone/WhatsApp, URL, contextos, prioridade e histórico.

Um canal só pode ficar ativo quando tiver contato e data de validação. O 0800 326 0506 aparece como pendente, inativo e sem validação. **Não ative esse número sem confirmação administrativa da operação.** O motor de IA não usa canal inativo; para Stone fora do território, sem canal validado, a resposta deve pedir continuidade à operação sem inventar contato.

## 4. Revisar os prompts V3

A versão 3.5 mantém os prompts publicados e cria um rascunho novo do conjunto `v3_comercial`. O rascunho reforça a identidade “Maria Clara, especialista virtual da Stone Cariri”, a naturalidade no WhatsApp, a jornada Ton, a diferença entre interesse e intenção, o uso de mídias oficiais, o parcelamento sem presunção de juros, as alternativas de objeção e o encaminhamento Stone.

O rascunho **não é publicado automaticamente**. Para comparar, abra **Laboratório → conversas de teste**, escolha o conjunto V3 e a versão desejada. A publicação continua sendo uma ação explícita em **Maria Clara → Prompts**. Não publique sem aprovação comercial e sem uma bateria real aprovada.

## 5. Usar a homologação automatizada

Abra **Laboratório → homologação automatizada**.

1. Escolha a modalidade: rápida (10), intermediária (30), completa (100) ou personalizada.
2. Se quiser, selecione categoria e IDs de cenários.
3. Confirme os modelos de Maria Clara, cliente e auditor. O padrão é GPT-4.1 Mini; a troca não é automática.
4. Escolha a versão de prompt e o conjunto comercial, se houver.
5. Defina limite de turnos, repetições, orçamento máximo em reais e máximo de chamadas.
6. Inicie. O processamento continua na API mesmo que o navegador seja fechado.
7. Acompanhe executados, aprovados, reprovados, inconclusivos, nota, custo, tokens e critérios.
8. Pause, retome, cancele ou reexecute reprovados. A retomada após reinício da API é automática para execuções pendentes/em andamento.
9. Abra um cenário para ver a conversa, as bolhas, as mídias, as ferramentas, os argumentos/retornos, as permissões, as respostas rejeitadas, o determinismo e a auditoria.
10. Exporte JSON, CSV ou relatório Markdown. Compare duas execuções para ver regressões, corrigidos, custo e tokens.
11. Gere o diagnóstico consolidado. Ele sugere causas e ações, mas **não altera código, prompt ou regra**.

A modalidade completa de 100 cenários consome créditos reais. Não a execute sem orçamento autorizado. O painel mostra estimativa, não faturamento.

## 6. Critérios de leitura

Uma execução só é marcada como critérios atingidos quando a bateria está completa, a aprovação é de pelo menos 90%, todos os cenários críticos foram aprovados e não há erro de infraestrutura. Isso é um critério técnico/comercial automatizado, não uma autorização de produção.

Estados possíveis: aprovado, reprovado, inconclusivo, não executado, erro de infraestrutura e erro do avaliador. “Não executado” nunca conta como aprovado. A nota qualitativa não compensa falha crítica determinística.

## 7. Rollback

O rollback de código é feito pelo ZIP/commit da 3.4.2. Como as migrations 0010/0011 são aditivas, não é necessário removê-las para voltar o código; a 3.4.2 ignora as tabelas e campos novos. Se for necessário remover o esquema novo, faça backup antes e execute apenas em ambiente de teste:

```sql
-- rollback destrutivo, somente com backup e autorização
drop table if exists homologacao_resultados;
drop table if exists homologacao_execucoes;
drop table if exists canais_oficiais_historico;
alter table mensagens_teste drop column if exists midias;
alter table canais_oficiais drop column if exists prioridade;
alter table canais_oficiais drop column if exists contextos;
alter table canais_oficiais drop column if exists finalidade;
```

Não remova valores de enum no PostgreSQL sem recriar o tipo; a reversão do enum não faz parte do rollback normal. O canal 0800 permanece inativo durante qualquer rollback.

## 8. Checklist de homologação

| Item | Como conferir |
|---|---|
| Suíte | `npm test` termina com 190/190 |
| Typecheck | `npm run typecheck` termina com EXIT=0 |
| Build | `npm run build` termina com EXIT=0 |
| Migration | 0010 e 0011 aplicadas no banco de teste; criação em banco limpo ainda depende do shim do schema `auth` |
| Canais | 0800 inativo, sem validação, tipo encaminhamento |
| Canal ativo | API recusa ativo sem contato/data de validação |
| Intenção | “quanto custa” não libera link; “pode mandar o link” libera |
| Confirmação curta | “quero sim” após pergunta de preço não libera link; após pergunta de link libera |
| Marcas | “quero conhecer Stone” não vira marca atual |
| Stone fora | Sem oportunidade local, sem oferta Ton, sem promessa de visita |
| Parcelas | 12x sem juros só quando o backend confirmar juros zero |
| Mídia | Foto oficial aparece no Laboratório e na homologação |
| Bateria | 100 cenários, 11 categorias, IDs únicos |
| Rubrica | 13 competências, versão 3.5.0, nota mínima 8, 90% |
| Execução | Iniciar, pausar, retomar, cancelar, reexecutar e exportar |
| Comparação | Regressões e corrigidos entre duas execuções |
| IA real | Execução mínima não realizada: a chave do ambiente está vazia; a bateria completa segue pendente de orçamento e configuração |
| Prompts | V3 novo em rascunho; V2 e versões anteriores preservados |
| Segurança | Nenhuma chave, CPF, cartão, CVV ou token em código, banco, log ou ZIP |

## 9. Pendências antes de produção

- Confirmar administrativamente o 0800 326 0506 antes de ativá-lo.
- Rodar a bateria real completa com orçamento autorizado e revisar os cenários críticos.
- Fazer revisão humana das conversas e do diagnóstico; a IA auditora não substitui o responsável comercial.
- Separar preços por modelo/papel no cálculo de custo, se a operação quiser contabilidade por modelo.
- Validar o fluxo de retomada em uma instância única; uma fila distribuída não faz parte desta etapa.
- Não iniciar a Etapa 4 sem aprovação explícita.
