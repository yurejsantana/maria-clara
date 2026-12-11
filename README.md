# Maria Clara

Plataforma de inteligência comercial com atendimento pelo WhatsApp para as marcas Stone e Ton. A agente qualifica leads, apresenta a oferta adequada e encaminha cada oportunidade para o time certo; a operação acompanha tudo em um painel único.

**Status: Etapa 3.5.1 — correção da homologação automatizada (candidata à homologação).** A revisão elimina o erro `Unrecognized key(s) in object: 'categoria'` na interface, troca IDs manuais por seletores de conjuntos/prompts, registra a versão exata usada, explica o limite de chamadas por cenário, separa chamadas de Maria/cliente/ferramentas/auditor, reforça o orçamento e apresenta a estimativa em US$. A suíte está em **198/198**, typecheck e build passam. **Nada foi publicado, enviado por WhatsApp ou pago de verdade.** A execução de 11/12/2026 usou mock local e mede o fluxo técnico; a qualidade comercial com IA real continua não medida. O V3 permanece em rascunho, o 0800 continua inativo e a Etapa 4 segue proibida. O roteiro está em `docs/13-guia-3.5.1.md`.

## Requisitos

- Node.js 22 ou superior
- PostgreSQL 16 (local ou via Docker)
- Docker e Docker Compose (opcional, para o ambiente completo)

## Estrutura

```
apps/api          API Fastify: auth, catálogo, taxas, regras comerciais, inteligência e laboratório
apps/web          painel React + Vite + Tailwind
packages/core     regras puras: dinheiro, credenciais, comercial e motor de IA
packages/db       pool, migrations, seed, repositórios
packages/shared   schemas Zod e registry de configurações
worker            heartbeat, expiração de reservas e follow-up simulado
supabase/migrations  DDL versionado (0001_init a 0011_v3_5_canal_encaminhamento)
db                seed idempotente, base IBGE e bootstrap local
docs              especificação, plano, revisão 1.1, estado e evidências
tests             suíte de API, banco, core e RLS
storage           fotos de produtos no modo local (fora do Git)
```

## Execução local

### 1. Dependências e variáveis

```bash
npm install
cp .env.example .env
```

Edite o `.env` apenas se necessário. O valor padrão aponta para o PostgreSQL local com usuário e senha `maria_clara`. Troque `AUTH_JWT_SECRET` e `ADMIN_PASSWORD` antes de qualquer uso fora da máquina de desenvolvimento.

### 2. Banco de dados

Com PostgreSQL instalado:

```bash
bash scripts/dev-db.sh maria_clara_dev
bash scripts/dev-db.sh maria_clara_test
npm run db:migrate
npm run db:seed
npm run db:admin
```

O `db:admin` cria o administrador definido em `ADMIN_EMAIL` e `ADMIN_PASSWORD` (padrão `admin@maria.local` / `troque-esta-senha`).

`npm run db:reset -- --force` apaga e recria o banco de desenvolvimento aplicando migrations e seed. Use apenas em ambiente local; o comando é bloqueado quando `NODE_ENV=production`.

### 3. Desenvolvimento

Em terminais separados:

```bash
npm run dev:api      # http://localhost:3000
npm run dev:web      # http://localhost:5173
npm run dev:worker   # worker: heartbeat, expiração de reservas e follow-up simulado
```

O Vite encaminha `/api` e `/health` para a API. Acesse `http://localhost:5173`, entre com o administrador e use **Catálogo**, **Taxas**, **Inteligência**, **Laboratório** e **Configurações**.

### 4. Build de produção sem Docker

```bash
npm run build
NODE_ENV=production npm start
```

A API serve o painel compilado em `apps/web/dist` na mesma porta (`PORT`, padrão 3000). Em produção, o boot é recusado se `DATABASE_URL`, `AUTH_JWT_SECRET` ou a senha do administrador ainda estiverem com os valores padrão de desenvolvimento.

## Catálogo, taxas e configuração

- **Produtos:** código, marca, nome, descrição, características, benefícios, prioridade, ativo/inativo, fotos por upload local ou URL e ofertas vinculadas. A T3 Smart nasce como prioridade 1.
- **Ofertas:** valor de tabela, desconto percentual, parcelas, cupom, vigência e link de contratação. A publicação exige link e grava uma versão imutável em `ofertas_versoes`; alterações posteriores criam nova versão sem mudar o que foi apresentado ou vendido.
- **Cupons:** percentual ou valor fixo, vigência e limite de usos, sempre vinculados a uma oferta.
- **Taxas:** plano, bandeira, modalidade, parcelas, faixa de faturamento, prazo, período promocional, vigência e fonte. O banco impede sobreposição da mesma combinação; a API responde 409 com mensagem clara.
- **Calculadora:** taxa e valor líquido com `decimal.js` e arredondamento comercial, sem ponto flutuante.
- **CSV:** exportação e importação de taxas com separador `;`; linhas inválidas não impedem as válidas e a resposta 207 lista cada rejeição.
- **Configurações:** registry tipado com limites, opções e pares mínimo/máximo; valores fora da regra retornam 422 em português e toda alteração fica na auditoria.
- **Fotos:** o modo local grava em `storage/produtos` e serve em `/media/`. A interface está preparada para trocar o armazenamento pelo Supabase Storage sem mudar o painel.

## Regras comerciais da Etapa 2

A migration incremental é `supabase/migrations/0004_regras_comerciais.sql`; rode `npm run db:migrate` antes de iniciar a API. Os endpoints internos exigem autenticação:

- `POST /api/v1/comercial/avaliar`: avalia fatos sem persistir e devolve classificação, território, intenção, funil, próxima ação e contexto da futura IA.
- `POST /api/v1/comercial/leads`: cria ou atualiza pelo telefone normalizado, registra histórico e aceita reclassificação manual com `justificativa`.
- `GET /api/v1/comercial/leads/:id`: devolve lead, histórico de classificação/intenções/transições e ações pendentes.
- `POST /api/v1/comercial/leads/:id/transicoes`: valida a transição na máquina de estados e devolve 422 quando ela é proibida.
- `POST /api/v1/comercial/taxas/:taxaId/snapshots`: grava o snapshot idempotente da taxa efetivamente usada.

A IA da Etapa 3 recebe o contexto estruturado e só pode devolver fatos extraídos; perfil, estágio, canal e oportunidade continuam sendo calculados pelo domínio determinístico. Os testes de mesa estão em `tests/regras-comerciais.test.ts`.

## Revisão da inteligência e homologação (Etapa 3.1)

- **Extração real:** no modo OpenAI, o modelo devolve fatos em JSON estruturado, validado por tipos e campos permitidos. A ferramenta `extrair_informacoes` pode atualizar a memória, respeitar correções e disparar nova avaliação determinística de classificação, intenção e território antes da resposta. A extração por regex ficou restrita ao provedor simulado.
- **Contexto comercial:** a validação considera cliente, produto, plano, bandeira, modalidade, parcelas, faturamento, prazo, promoção e vigência. Oferta vencida, futura, inativa ou em rascunho não é usada em atendimento real; taxa válida em outro contexto não passa.
- **Links e contatos:** só são autorizados links publicados, ativos, validados, vigentes quando aplicável e compatíveis com o contexto. O validador compara a URL completa (sem aceitar prefixo) e distingue link de contratação de canal oficial; a contratação depende da etapa comercial.
- **Calculadora:** a IA não informa percentual arbitrário. A ferramenta consulta a taxa por identificador ou combinação validada e devolve o cálculo determinístico; hipóteses só aparecem identificadas como não oficiais, e valores líquidos são conferidos antes da apresentação.
- **Consumo:** o orçamento considera histórico, tamanho do prompt, chamadas sucessivas, ferramentas e tokens acumulados; reservas de turno evitam estouro por requisições simultâneas. Custos são gravados mesmo em falha ou bloqueio, e o laboratório separa simulado de real.
- **Testes do adaptador:** `tests/openai.test.ts` usa HTTP simulado no formato Responses API para múltiplas ferramentas, fatos atualizados, continuação, autenticação, timeout, limites e respostas incompletas. Isso valida o adaptador, não a qualidade do modelo real.
- **Homologação:** o painel descobre a configuração pública em `/api/v1/auth/config` e autentica pelo Supabase quando `AUTH_PROVIDER=supabase`; o modo local continua intacto. O passo a passo de GitHub privado, Railway, Supabase, OpenAI, HTTPS, migrations, health check, administrador e volume está no guia.

## Inteligência e laboratório (Etapa 3)

As migrations incrementais são `0006_inteligencia_laboratorio.sql`, `0007_consumo_separado.sql`, `0008_diagnostico_turno.sql`, `0009_v3_fluxos_pedidos.sql`, `0010_v3_5_homologacao_canais.sql` e `0011_v3_5_canal_encaminhamento.sql`; rode `npm run db:migrate` e `npm run db:seed` antes de usar as telas novas.

- **Inteligência:** edita identidade, prompt principal, instruções Ton e Stone, comunicação, técnicas, objeções, base de conhecimento, modelo, parâmetros e limites. Cada prompt tem versões; é possível criar rascunho, ativar, comparar e restaurar. Prompts nunca sobrescrevem as regras determinísticas.
- **Laboratório:** cria uma sessão de teste com lead sintético, escolhe prompt publicado ou rascunho e o modo `simulado` ou `openai`. Mostra respostas separadas, fatos extraídos, classificação, intenção, território, estágio, ferramentas, bloqueios, tokens e custo estimado. Sessões podem ser reiniciadas, consultadas e avaliadas.
- **Isolamento:** o laboratório não cria conversas, mensagens, oportunidades, follow-ups ou vendas reais. Leads de teste usam `is_teste=true`, telefone `teste:<uuid>` e origem `teste`.

### Configurar a OpenAI depois

O modo simulado é o padrão e não usa rede. Para testar o modelo real, preencha no `.env` do backend:

```bash
OPENAI_API_KEY=sua-chave
OPENAI_MODEL=gpt-4.1-mini
# opcional, para um gateway compatível:
OPENAI_BASE_URL=
```

Reinicie a API. A chave é lida somente no servidor e nunca é enviada ao navegador, gravada em logs ou versionada. Sem chave válida, a criação de sessão em modo `openai` retorna 422; o laboratório continua funcionando no modo simulado. O custo exibido é uma estimativa calculada por `ia.preco_entrada_por_milhao` e `ia.preco_saida_por_milhao`, não o faturamento confirmado da OpenAI.

### Testar as conversas

O script `scripts/evidencia-etapa3.ts` cria cinco sessões no laboratório (lead Ton, lead Stone, cliente existente, faturamento projetado ausente e cidade fora do território) e imprime respostas e metadados:

```bash
DATABASE_URL=postgres://maria_clara:maria_clara@localhost:5432/maria_clara_dev \
  node --import tsx scripts/evidencia-etapa3.ts
```

Ele requer a API em execução em `http://localhost:3000` e as credenciais locais do administrador. A saída usada como evidência está em `docs/evidencias/etapa-3-conversas.txt`.

## Docker Compose

```bash
sh scripts/preparar-compose.sh
docker compose up --build -d
```

O script gera `.env` com permissão `600` e credenciais aleatórias para JWT, administrador e PostgreSQL; ele imprime a senha inicial do administrador uma única vez. Isso é necessário porque o Compose usa `NODE_ENV=production` e bloqueia as credenciais padrão de desenvolvimento. Se `.env` já existir, o script não o sobrescreve.

Serviços: `db` (PostgreSQL 16 com volume persistente), `api` (ENTRYPOINT executa migrations, seed e administrador antes de iniciar o servidor, painel servido na porta 3000) e `worker` (com `SKIP_SETUP=true`, sem repetir o setup). O endpoint de saúde é `http://localhost:3000/health`.

O Compose foi validado sintaticamente e o build foi executado fora de contêiner neste ambiente, que não possui Docker. A primeira subida em máquina com Docker continua como verificação pendente.

## Testes

```bash
npm test
npm run typecheck
```

A suíte usa o banco `maria_clara_test` (ou `TEST_DATABASE_URL`), aplica migrations, cria o administrador de teste e cobre API, banco, regras puras, políticas RLS, os fluxos comerciais das etapas 1 e 2, a inteligência/laboratório da Etapa 3 e os incrementos V3 da Etapa 3.4 e 3.5. Resultado atual: **198 testes, todos aprovados**. A bateria de 50 cenários faz parte do `npm test` e gera `docs/evidencias/cenarios-50-resultados.json`; a bateria versionada da 3.5 tem 100 cenários. As saídas finais estão em `docs/evidencias/etapa-3.5.1-testes.txt`, `docs/evidencias/etapa-3.5.1-typecheck.txt` e `docs/evidencias/etapa-3.5.1-build.txt`.

O workflow `.github/workflows/ci.yml` executa typecheck, testes e build com um serviço PostgreSQL 16. A execução remota no GitHub ainda é pendência de homologação.

## Autenticação

- `AUTH_PROVIDER=local`: login por e-mail e senha, hash scrypt, token JWT HS256 assinado pela API. Indicado para desenvolvimento e para operação sem Supabase.
- `AUTH_PROVIDER=supabase`: o painel autentica pelo Supabase Auth e a API valida o JWT por JWKS, com vínculo do perfil em `perfis.auth_user_id`. A URL e a chave anon pública são entregues por `/api/v1/auth/config`; a service_role nunca vai ao navegador.

Papéis: `admin` (edita tudo), `gestor` e `atendente` (leitura; alterações exigem admin). Perfil inativo recebe 403 mesmo com token válido.

## Documentação

Comece por `docs/00-leia-me.md`. O estado atual e a próxima etapa estão em `docs/ESTADO.md`; o passo a passo da 3.5.1, em `docs/13-guia-3.5.1.md`; o diagnóstico da correção, em `docs/etapa-3.5.1-diagnostico.md`; o passo a passo da 3.5, em `docs/13-guia-3.5.md`; a arquitetura da homologação, em `docs/etapa-3.5-arquitetura-homologacao.md`; o diagnóstico e o relatório da 3.5, em `docs/etapa-3.5-diagnostico-causas.md` e `docs/etapa-3.5-relatorio.md`; o guia geral de homologação, em `docs/12-guia-implantacao.md`; os materiais da 3.4.2, 3.4.1 e 3.4 continuam em `docs/13-guia-3.4.2.md`, `docs/etapa-3.4.2-diagnostico-causas.md`, `docs/etapa-3.4.2-relatorio.md`, `docs/13-guia-3.4.1.md`, `docs/etapa-3.4.1-diagnostico-causas.md`, `docs/etapa-3.4.1-relatorio.md` e `docs/evidencias/`; os da Etapa 3.3, em `etapa-3.3-diagnostico.md` e `etapa-3.3-criterios.md`; os da Etapa 3.2, em `etapa-3.2-diagnostico.md` e `etapa-3.2-criterios.md`; os critérios das etapas anteriores, em `docs/evidencias/etapa-3.1-criterios.md`, `etapa-3-criterios.md`, `etapa-2-criterios.md` e `etapa-1-criterios.md`; os ajustes aprovados na revisão 1.1, em `docs/10-revisao-1.1.md`.

## Princípios

O sistema pertence à operação. Nenhum componente depende do Manus em tempo de execução, não há autenticação da plataforma nem IA proprietária obrigatória, e os dados permanecem em PostgreSQL com exportação integral.

O backend controla permissões comerciais; a IA controla a conversa. As regras comerciais rodam em código determinístico e a IA apenas redige, extrai informação e propõe ação dentro de limites validados. Preço, taxa, desconto e classificação nunca dependem da interpretação do modelo.

Parâmetros comerciais ficam no banco e são editáveis pelo painel com auditoria. Decisões ainda não confirmadas pela operação permanecem parametrizáveis e marcadas como pendentes em `docs/05-pendencias.md`.

## Limitações desta etapa

- Sem Docker no ambiente de desenvolvimento usado, o `docker compose up` não foi executado; apenas a sintaxe e o build foram verificados.
- Conversas e CRM continuam placeholders navegáveis; Inteligência, Laboratório, condições V3, pedidos, reservas e follow-up estão implementados em modo simulado.
- O worker expira reservas e enfileira follow-up candidato em simulação; não há envio real de WhatsApp.
- Não há envio real por WhatsApp, pagamento ou deploy. A execução da homologação com IA real depende de uma chave configurada apenas no backend; nenhuma chave é versionada, exibida no painel ou gravada nas evidências. O Supabase Storage ainda não substituiu o volume local de fotos.
- Os percentuais de taxa continuam em rascunho até a conferência da planilha oficial da operação.
- A bateria completa de 100 cenários com IA real não foi executada nesta entrega por falta de orçamento autorizado; o motor, o painel e os critérios estão prontos. O 0800 326 0506 permanece inativo até confirmação administrativa, e os prompts V3 continuam em rascunho.

## Evidências da Etapa 3.5.1

| Evidência | Arquivo |
|---|---|
| Guia resumido da 3.5.1 | [`docs/13-guia-3.5.1.md`](docs/13-guia-3.5.1.md) |
| Diagnóstico da causa raiz | [`docs/etapa-3.5.1-diagnostico.md`](docs/etapa-3.5.1-diagnostico.md) |
| Saída final de `npm test` (198/198) | [`docs/evidencias/etapa-3.5.1-testes.txt`](docs/evidencias/etapa-3.5.1-testes.txt) |
| Typecheck e build | [`docs/evidencias/etapa-3.5.1-typecheck.txt`](docs/evidencias/etapa-3.5.1-typecheck.txt), [`etapa-3.5.1-build.txt`](docs/evidencias/etapa-3.5.1-build.txt) |
| Smoke HTTP (opções, estimativa, recusa de `categoria`, versão) | [`docs/evidencias/etapa-3.5.1-smoke.txt`](docs/evidencias/etapa-3.5.1-smoke.txt) |
| Execução mockada | [`docs/evidencias/etapa-3.5.1-mock.txt`](docs/evidencias/etapa-3.5.1-mock.txt) |
| Interface — formulário, validação, sem chave e execução | [`formulário`](docs/evidencias/etapa-3.5.1-interface-formulario.png), [`validação`](docs/evidencias/etapa-3.5.1-interface-validacao.png), [`sem chave`](docs/evidencias/etapa-3.5.1-interface-sem-chave.png), [`execução`](docs/evidencias/etapa-3.5.1-interface-execucao.png) |

## Evidências da Etapa 3.5

| Evidência | Arquivo |
|---|---|
| Guia da Etapa 3.5 | [`docs/13-guia-3.5.md`](docs/13-guia-3.5.md) |
| Arquitetura da homologação | [`docs/etapa-3.5-arquitetura-homologacao.md`](docs/etapa-3.5-arquitetura-homologacao.md) |
| Diagnóstico de causas | [`docs/etapa-3.5-diagnostico-causas.md`](docs/etapa-3.5-diagnostico-causas.md) |
| Relatório da revisão | [`docs/etapa-3.5-relatorio.md`](docs/etapa-3.5-relatorio.md) |
| Saída final de `npm test` (190/190) | [`docs/evidencias/etapa-3.5-testes.txt`](docs/evidencias/etapa-3.5-testes.txt) |
| Typecheck e build | [`docs/evidencias/etapa-3.5-typecheck.txt`](docs/evidencias/etapa-3.5-typecheck.txt), [`etapa-3.5-build.txt`](docs/evidencias/etapa-3.5-build.txt) |
| Migrations e seed | [`docs/evidencias/etapa-3.5-migrations.txt`](docs/evidencias/etapa-3.5-migrations.txt), [`etapa-3.5-seed.txt`](docs/evidencias/etapa-3.5-seed.txt) |
| Smoke HTTP e catálogo de homologação | [`docs/evidencias/etapa-3.5-smoke.txt`](docs/evidencias/etapa-3.5-smoke.txt) |
| Bateria versionada (100 cenários) | [`packages/core/src/homologacao/cenarios-v3.5.json`](packages/core/src/homologacao/cenarios-v3.5.json) |

## Evidências da Etapa 3.4.2

| Evidência | Arquivo |
|---|---|
| Guia da Etapa 3.4.2 | [`docs/13-guia-3.4.2.md`](docs/13-guia-3.4.2.md) |
| Diagnóstico de causas | [`docs/etapa-3.4.2-diagnostico-causas.md`](docs/etapa-3.4.2-diagnostico-causas.md) |
| Relatório da revisão | [`docs/etapa-3.4.2-relatorio.md`](docs/etapa-3.4.2-relatorio.md) |
| Conversa obrigatória | [`docs/evidencias/etapa-3.4.2-conversa.md`](docs/evidencias/etapa-3.4.2-conversa.md) |
| Saída final de `npm test` (179/179) | [`docs/evidencias/etapa-3.4.2-testes.txt`](docs/evidencias/etapa-3.4.2-testes.txt) |
| Typecheck e build | [`docs/evidencias/etapa-3.4.2-typecheck.txt`](docs/evidencias/etapa-3.4.2-typecheck.txt), [`etapa-3.4.2-build.txt`](docs/evidencias/etapa-3.4.2-build.txt) |

## Evidências da Etapa 3.4.1

| Evidência | Arquivo |
|---|---|
| Guia da Etapa 3.4.1 | [`docs/13-guia-3.4.1.md`](docs/13-guia-3.4.1.md) |
| Diagnóstico de causas | [`docs/etapa-3.4.1-diagnostico-causas.md`](docs/etapa-3.4.1-diagnostico-causas.md) |
| Relatório da revisão | [`docs/etapa-3.4.1-relatorio.md`](docs/etapa-3.4.1-relatorio.md) |
| Conversa obrigatória | [`docs/evidencias/etapa-3.4.1-conversa.md`](docs/evidencias/etapa-3.4.1-conversa.md) |
| Saída final de `npm test` (170/170) | [`docs/evidencias/etapa-3.4.1-testes.txt`](docs/evidencias/etapa-3.4.1-testes.txt) |
| Typecheck e build | [`docs/evidencias/etapa-3.4.1-typecheck.txt`](docs/evidencias/etapa-3.4.1-typecheck.txt), [`etapa-3.4.1-build.txt`](docs/evidencias/etapa-3.4.1-build.txt) |

## Evidências da Etapa 3.4

| Evidência | Arquivo |
|---|---|
| Guia da Etapa 3.4 | [`docs/13-guia-3.4.md`](docs/13-guia-3.4.md) |
| Diagnóstico das alterações | [`docs/evidencias/etapa-3.4-diagnostico.md`](docs/evidencias/etapa-3.4-diagnostico.md) |
| Checklist de homologação | [`docs/evidencias/etapa-3.4-checklist-homologacao.md`](docs/evidencias/etapa-3.4-checklist-homologacao.md) |
| Relatório dos 50 cenários | [`docs/evidencias/etapa-3.4-relatorio-cenarios.md`](docs/evidencias/etapa-3.4-relatorio-cenarios.md) |
| Resultados brutos dos 50 cenários | [`docs/evidencias/cenarios-50-resultados.json`](docs/evidencias/cenarios-50-resultados.json) |
| Saída final de `npm test` (165/165) | [`docs/evidencias/etapa-3.4-testes.txt`](docs/evidencias/etapa-3.4-testes.txt) |
| Typecheck e build | [`docs/evidencias/etapa-3.4-typecheck.txt`](docs/evidencias/etapa-3.4-typecheck.txt), [`etapa-3.4-build.txt`](docs/evidencias/etapa-3.4-build.txt) |

## Evidências da Etapa 3.3

| Evidência | Arquivo |
|---|---|
| Diagnóstico da causa raiz e correções | [`docs/evidencias/etapa-3.3-diagnostico.md`](docs/evidencias/etapa-3.3-diagnostico.md) |
| Critérios e checklist da Etapa 3.3 | [`docs/evidencias/etapa-3.3-criterios.md`](docs/evidencias/etapa-3.3-criterios.md) |
| Saída final de `npm test` (90/90) | [`docs/evidencias/etapa-3.3-testes.txt`](docs/evidencias/etapa-3.3-testes.txt) |
| Typecheck final | [`docs/evidencias/etapa-3.3-typecheck.txt`](docs/evidencias/etapa-3.3-typecheck.txt) |
| Build final | [`docs/evidencias/etapa-3.3-build.txt`](docs/evidencias/etapa-3.3-build.txt) |
| Laboratório com níveis de permissão e catálogo informativo | [`docs/evidencias/etapa-3.3-laboratorio.webp`](docs/evidencias/etapa-3.3-laboratorio.webp) |

## Evidências da Etapa 3.2

| Evidência | Arquivo |
|---|---|
| Diagnóstico da causa raiz e correções | [`docs/evidencias/etapa-3.2-diagnostico.md`](docs/evidencias/etapa-3.2-diagnostico.md) |
| Critérios e checklist da Etapa 3.2 | [`docs/evidencias/etapa-3.2-criterios.md`](docs/evidencias/etapa-3.2-criterios.md) |
| Saída final de `npm test` (87/87) | [`docs/evidencias/etapa-3.2-testes.txt`](docs/evidencias/etapa-3.2-testes.txt) |
| Typecheck final | [`docs/evidencias/etapa-3.2-typecheck.txt`](docs/evidencias/etapa-3.2-typecheck.txt) |
| Build final | [`docs/evidencias/etapa-3.2-build.txt`](docs/evidencias/etapa-3.2-build.txt) |
| Comparação de composição de tokens | [`docs/evidencias/etapa-3.2-tokens.json`](docs/evidencias/etapa-3.2-tokens.json) |
| Laboratório com inspeção por turno | [`docs/evidencias/etapa-3.2-laboratorio.webp`](docs/evidencias/etapa-3.2-laboratorio.webp) |

## Evidências da Etapa 3.1

| Evidência | Arquivo |
|---|---|
| Guia de implantação para homologação | [`docs/12-guia-implantacao.md`](docs/12-guia-implantacao.md) |
| Critérios e checklist da Etapa 3.1 | [`docs/evidencias/etapa-3.1-criterios.md`](docs/evidencias/etapa-3.1-criterios.md) |
| Saída final de `npm test` (79/79) | [`docs/evidencias/etapa-3.1-testes.txt`](docs/evidencias/etapa-3.1-testes.txt) |
| Typecheck final | [`docs/evidencias/etapa-3.1-typecheck.txt`](docs/evidencias/etapa-3.1-typecheck.txt) |
| Build final | [`docs/evidencias/etapa-3.1-build.txt`](docs/evidencias/etapa-3.1-build.txt) |
| Conversas simuladas e consumo separado | [`docs/evidencias/etapa-3.1-conversas.txt`](docs/evidencias/etapa-3.1-conversas.txt) |
| Evidência HTTP do adaptador OpenAI simulado | [`docs/evidencias/etapa-3.1-openai-http.txt`](docs/evidencias/etapa-3.1-openai-http.txt) |
| Tela de login do painel | [`docs/evidencias/etapa-3.1-login.png`](docs/evidencias/etapa-3.1-login.png) |
| Laboratório com consumo simulado/real separado | [`docs/evidencias/etapa-3.1-laboratorio.png`](docs/evidencias/etapa-3.1-laboratorio.png) |
