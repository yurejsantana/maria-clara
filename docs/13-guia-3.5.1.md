# Guia resumido de atualização e uso — versão 3.5.1

Esta revisão corrige a homologação automatizada da 3.5.0. Ela não altera prompts comerciais, não publica o V3, não troca o modelo principal, não cria migrations e não inicia a Etapa 4.

## 1. O que mudou

- O painel não envia mais a chave `categoria`; o payload é montado campo a campo em `homologacao-payload.ts`.
- “ID do conjunto V3” e “ID da versão de prompt” viraram seletores com nome, versão, estado de publicação e blocos.
- V2 — blocos ativos voltou a ser o padrão; o V3 em rascunho é uma escolha explícita.
- A execução registra a versão exata do conjunto, o estado de publicação e a versão do bloco substituído.
- “Máx. chamadas” está documentado e implementado como limite **por cenário**, com contagem separada de Maria, cliente, ferramentas e auditor.
- Orçamento é verificado antes do turno, depois da Maria e antes da auditoria; o teto de chamadas também é aplicado dentro do turno, e o diagnóstico registra o motivo da interrupção.
- A estimativa antes do início mostra cenários, repetições, chamadas, tokens, custo em **US$**, fonte dos preços e limitação.
- O padrão de orçamento subiu para US$ 15 e o de chamadas por cenário para 40.
- A lista e o detalhe sincronizam a execução recém-criada; o painel deixa de abrir a execução anterior.

## 2. Atualizar uma instalação 3.5.0

Não há migration nova. O banco da 3.5.0 continua válido.

```bash
git status
git log --oneline -1          # deve estar em 1384a14 antes de aplicar a 3.5.1
pg_dump "$DATABASE_URL" > backup-3.5.0.sql
```

Extraia o ZIP 3.5.1 ou faça checkout do commit entregue. Depois:

```bash
npm ci
npm run db:migrate            # idempotente; não há migration 3.5.1
npm test                      # 198/198
npm run typecheck
npm run build
```

Reinicie a API e o worker. O `db:seed` é opcional nesta revisão: ele não é necessário para a correção e não deve ser usado para “publicar” o V3. Se for executado, continua idempotente e mantém o conjunto V3 como rascunho.

Se a instalação usa Docker Compose:

```bash
docker compose down
docker compose up -d --build
```

## 3. Usar a homologação pelo painel

1. Entre como administrador ou gestor.
2. Abra **Laboratório → homologação automatizada**.
3. Escolha a modalidade. Rápido usa 10 cenários, intermediário 30, completo 100; personalizado permite marcar categorias e cenários.
4. Deixe o conjunto em **V2 — blocos ativos** ou escolha **V3 — inteligência comercial v1 · rascunho**. O texto abaixo do seletor confirma o estado.
5. Opcionalmente, escolha um bloco em “substituir bloco de prompt”. Versões históricas e rascunhos aparecem para comparação.
6. Ajuste turnos, repetições, orçamento em US$ e máximo de chamadas **por cenário**.
7. Confira a estimativa: cenários × repetições, chamadas totais, custo em US$ e limitação.
8. Clique em “usar estimativa como orçamento (com 20% de margem)” ou informe o teto manualmente.
9. Clique em “iniciar bateria”. O processamento continua no servidor se o navegador fechar.
10. Acompanhe a execução, abra um cenário e veja conversa, verificações, auditoria, chamadas por papel e diagnóstico.

### Como ler as chamadas

O painel mostra, por cenário:

```text
chamadas deste cenário: 4 / 8 · maria 2 · cliente 1 · ferramentas 0 · auditor 1
```

- **maria**: extração de fatos + resposta principal + retentativas/continuações do turno;
- **cliente**: uma chamada por turno simulado;
- **ferramentas**: cada ferramenta executada, sem contar a pseudo-ferramenta de extração;
- **auditor**: uma chamada final, se o limite e o orçamento permitirem.

O total é por cenário. A bateria completa multiplica por cenários e repetições. O saldo do teto é passado ao turno, que interrompe extração, resposta, retentativas, continuações e ferramentas antes de ultrapassá-lo; cliente e auditor têm uma chamada reservada cada. Se o limite ou o orçamento acabarem antes da auditoria, o resultado fica inconclusivo e o motivo aparece em português.

## 4. Testar sem chave real

Sem `OPENAI_API_KEY`, o botão de iniciar devolve HTTP 422 com “OPENAI_API_KEY não configurada; o motor exige IA real para cliente, Maria Clara e auditor”. O painel mostra a mensagem em português e não cria execução.

Para testar o encanamento sem custo, aponte `OPENAI_BASE_URL` para um mock local da Responses API. O mock permite validar criação de sessão, turno, ferramentas, cliente, auditor, persistência e custo. Ele **não** homologa a qualidade comercial: o texto e a auditoria são artificiais.

## 5. Rollback

A 3.5.1 não altera schema. Para voltar à 3.5.0:

```bash
git checkout 1384a14
npm ci
npm run build
```

Reinicie os serviços. O banco pode continuar o mesmo; as execuções criadas na 3.5.1 têm campos extras no JSON de configuração (`chamadasMaria`, `chamadasCliente`, `chamadasFerramenta`, `chamadasAuditor`), que a 3.5.0 ignora. Não é necessário restaurar o backup apenas por causa desses campos. Restaure o backup se houver qualquer alteração comercial feita no período.

## 6. Limitações desta revisão

- A qualidade comercial com IA real continua não medida; a execução de 11/12/2026 usou mock e serve apenas como evidência técnica.
- O V3 permanece em rascunho. Publicar exige ato explícito do administrador e não faz parte desta revisão.
- O 0800 326 0506 continua inativo e sem validação.
- Nenhum deploy, envio de WhatsApp ou pagamento real foi feito.
- A Etapa 4 não foi iniciada.
