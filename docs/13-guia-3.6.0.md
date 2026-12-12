# Guia operacional de atualização e uso — versão 3.6.0

A versão `3.6.0` consolida o catálogo comercial em uma fonte única de verdade, substitui o cadastro duplicado de Condições V3, corrige os bugs técnicos levantados na homologação real da 3.5.1, adiciona a Central de Prontidão Comercial, inclui o Modo de Treinamento Comercial pelo painel e reformula o motor de homologação automatizada. Nenhuma publicação automática de prompt, integração real de WhatsApp, pagamento real ou início da Etapa 4 foi realizado.

## 1. Principais novidades para o administrador

- **Catálogo comercial único:** em **Comercial → Catálogo**, cada produto concentra descrição, características, benefícios, diferenciais, garantia oficial, fotos, cupons e condições comerciais por modalidade (`Ton convencional` e `Ton pronta entrega`), com histórico de versões. A aba duplicada **Condições V3** foi removida de **Maria Clara**.
- **Conflitos cadastrais explícitos:** se um produto já tinha preço, desconto, parcelas ou link diferentes entre **Ofertas** e **Condições V3**, a atualização não sobrescreve silenciosamente. O item aparece em **Catálogo → Conflitos cadastrais** para escolha lado a lado (`Oferta legada`, `Condição V3` ou `Personalizado`).
- **Central de Prontidão Comercial:** no **Dashboard** e antes de iniciar uma bateria na **Homologação**, o painel verifica 14 pré-requisitos sem gastar créditos OpenAI e aponta o link direto de cada ajuste.
- **Modo de Treinamento Comercial ("Ensinar Maria Clara"):** em qualquer resposta da agente no **Laboratório** ou na **Homologação**, você pode registrar a resposta desejada, explicar o motivo e gerenciar o histórico em **Maria Clara → Exemplos de treinamento**. Exemplos aprovados orientam a abordagem sem sobrescrever preços, taxas, links ou prompts publicados.
- **Homologação mais transparente:** consumo contabilizado separadamente para Maria Clara, cliente simulado e auditor; falhas críticas determinísticas separadas das falhas críticas do auditor; diagnóstico claro de cenários inconclusivos; botão para reprocessar apenas a auditoria sem refazer a conversa; reexecução direcionada (1 cenário, reprovados, inconclusivos ou falhas críticas).

## 2. Como atualizar uma instalação 3.5.1

### Passo 1 — Backup do banco e das fotos

```bash
pg_dump "$DATABASE_URL" > backup-pre-3.6.0.sql
```

Preserve também o diretório `storage/` (ou o volume `/app/storage` no Railway), onde ficam as fotos dos produtos.

### Passo 2 — Aplicar o código 3.6.0

- **Com Git:** faça pull/checkout do commit da versão `3.6.0`.
- **Pelo ZIP ou GitHub Desktop:** descompacte `maria-clara-3.6.0.zip` sobre a pasta do projeto mantendo `.env` e `storage/`, revise as alterações no GitHub Desktop e faça o commit/push para o repositório.

### Passo 3 — Dependências, migration e build

```bash
npm ci
npm run db:migrate
npm run typecheck
npm run build
```

A migration `0012_v3_6_catalogo_canonico_treinamento.sql` é aditiva e preserva integralmente produtos, fotos, ofertas legadas, condições V3, vendas e pedidos. Em Docker Compose:

```bash
docker compose down
docker compose up -d --build
```

## 3. Como usar o novo fluxo no dia a dia

1. **Conferir prontidão:** acesse o **Dashboard** e verifique se existe algum item em vermelho (`Bloqueador`) ou amarelo (`Atenção`).
2. **Resolver conflitos:** se houver conflito cadastrado, abra **Catálogo → Conflitos cadastrais**, clique em **Resolver conflito** e selecione a condição correta.
3. **Atualizar um preço ou link:** abra **Catálogo → Produtos**, clique em **Condições** no produto desejado, ajuste preço/desconto/parcelas/link (até 10.000 caracteres) e publique. Todas as ferramentas da Maria Clara passam a ler o novo valor imediatamente.
4. **Treinar a Maria Clara pelo painel:** abra **Inteligência → Laboratório**, teste uma conversa com um dos exemplos prontos de clientes (ou escreva livremente) e clique em **Ensinar Maria Clara** sob qualquer resposta que queira melhorar. Revise e aprove em **Maria Clara → Exemplos de treinamento**.
5. **Homologar com IA real:** abra **Laboratório → Homologação automatizada**, verifique a pré-verificação de prontidão e a estimativa em **US$**, comece pela modalidade **Rápido (10 cenários)** e depois avance para **Intermediário (30)** ou **Completo (100)**.

## 4. Rollback seguro para 3.5.1

Se precisar voltar à versão `3.5.1`:

```bash
psql "$DATABASE_URL" -f db/rollback_0012.sql
git checkout 5510dc8
npm ci
npm run build
```

Reinicie API e worker. O script `db/rollback_0012.sql` remove apenas as estruturas aditivas da `0012` e preserva integralmente todos os dados anteriores. Restaure `backup-pre-3.6.0.sql` apenas se desejar descartar também eventuais edições comerciais feitas durante o uso da 3.6.0.

## 5. Lembrete de segurança

- Nenhuma validação comercial real com OpenAI foi executada na geração deste pacote (apenas mock HTTP fiel à Responses API). A qualidade comercial só deve ser aprovada após a homologação com chave OpenAI real na sua instalação.
- Os prompts V3 permanecem em rascunho até publicação explícita no painel.
- O canal `0800 326 0506` continua inativo até confirmação oficial da operação.
