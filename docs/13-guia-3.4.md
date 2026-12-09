# Guia de atualização e implantação — Etapa 3.4

Este guia cobre a atualização de uma instalação 3.3 para a 3.4. Ele **não autoriza** deploy em produção, publicação dos prompts V3, envio de WhatsApp ou processamento de pagamento real. A entrega é candidata à homologação.

## 1. Pré-requisitos

Node.js 22, PostgreSQL 16 e acesso ao repositório. Docker é opcional. Separe uma cópia da base 3.3 antes de migrar.

```bash
pg_dump "$DATABASE_URL" > backup-3.3.sql
npm ci
npm run db:migrate
npm run db:seed
npm run db:admin
```

A migration nova é `supabase/migrations/0009_v3_fluxos_pedidos.sql`. Ela é aditiva: cria conjuntos de prompt, condições por fluxo, estoque, pedidos, reservas, pagamentos, eventos, encaminhamentos e tarefas de follow-up. O seed é idempotente e não publica o V3 nem reativa condições desativadas.

## 2. Parâmetros relevantes

A reserva de pronta entrega usa a configuração `v3.reserva_minutos`; quando ausente, o padrão é 30 minutos. O follow-up lê o fuso em `comunicacao.fuso` e a grade em `comunicacao.horario_comercial`; sem configuração, usa segunda a sexta, 08:00–18:00, em `America/Fortaleza`. O atendimento receptivo continua disponível 24 horas; a grade vale apenas para follow-up ativo. Ajuste esses valores no painel quando a operação definir os horários oficiais.

## 3. Subir a aplicação

Sem Docker:

```bash
npm run build
NODE_ENV=production npm start
```

Com Docker Compose, o procedimento continua o da Etapa 3.1:

```bash
sh scripts/preparar-compose.sh
docker compose up --build -d
```

O `api` executa migrations, seed e administrador no `ENTRYPOINT`; o `worker` usa `SKIP_SETUP=true` para não repetir o setup. O worker precisa estar rodando para expirar reservas e enfileirar follow-up. Ele **não envia WhatsApp** nesta etapa: grava a mensagem candidata para revisão.

## 4. Publicar ou não o V3

O conjunto V3 nasce em rascunho. O V2 continua sendo o padrão. Para homologar:

1. Abra **Inteligência** e confira os seis blocos V3.
2. Abra **Laboratório**, crie sessões com o conjunto V3 em modo simulado.
3. Só depois de revisar as respostas, publique o V3 explicitamente.
4. Registre quem publicou, quando e qual versão foi usada.

Não publique automaticamente por migration, seed, boot ou deploy. A publicação é uma decisão comercial.

## 5. Operar condições e pedidos

A aba **condições V3** permite editar condição por fluxo, status, vigência, território, links, Pix mascarado, frete, prazo, aplicativos e estoque. Toda condição provisória deve permanecer em rascunho.

A aba **pedidos e reservas** lista pedidos diretos. Admin ou gestor pode confirmar pagamento manualmente e cancelar. A confirmação é auditada; comprovante registrado pela IA não confirma pagamento. A logística só é liberada quando há pagamento confirmado e reserva válida.

## 6. Testes e evidências

```bash
npm test
npm run typecheck
npm run build
```

O `npm test` aplica migrations no banco `maria_clara_test`, roda a suíte e a bateria de 50 cenários, e grava o JSON em `docs/evidencias/cenarios-50-resultados.json`. Resultado esperado desta entrega: 165/165, com 45 cenários aprovados, 0 falhas e 5 não executados.

## 7. Checklist mínimo antes de liberar atendimento real

- Backup da base 3.3 validado.
- Migration 0009 aplicada em cópia de homologação.
- Worker ativo e sem erro de conexão.
- V2 preservado; V3 revisado e publicado apenas se aprovado.
- Condições oficiais conferidas; nenhuma taxa, link, prazo ou Pix provisório em condição publicada.
- Teste de pedido, reserva, comprovante, confirmação manual, logística, cancelamento e follow-up.
- Confirmação de que a IA não tem ferramenta de confirmação de pagamento.
- Logs sem CPF completo, cartão, CVV, senha ou token.
- Aceite humano registrado no checklist `docs/evidencias/etapa-3.4-checklist-homologacao.md`.

## 8. Rollback

Se a homologação falhar antes de qualquer publicação, pare API e worker, restaure o backup e faça o deploy da versão 3.3. A migration 0009 é aditiva; não remova tabelas nem dados sem autorização. Se o V3 já tiver sido publicado, inative a versão no painel antes do rollback de código.

## 9. Limitações desta entrega

Não houve deploy, publicação, WhatsApp real, pagamento real ou teste com chave OpenAI real. A qualidade comercial não foi medida com LLM real; a bateria é determinística/simulada. A execução real do Docker Compose, o CI no GitHub, a autenticação Supabase, a conferência da calculadora com a planilha oficial e os valores oficiais de taxas, prazos, Pix Zero, bandeiras e links continuam pendentes.
