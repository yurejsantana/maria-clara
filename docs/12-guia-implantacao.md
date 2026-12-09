# Guia de implantação — homologação real

Este guia leva o projeto do computador para uma instalação acessível pela internet, usando GitHub privado, Railway (API e worker), Supabase (PostgreSQL e autenticação) e OpenAI. Ele foi escrito para quem não tem experiência com servidores. **Não cole senhas, chaves ou tokens em conversas, issues ou commits.** Guarde-os apenas nos painéis dos provedores e nas variáveis do Railway.

> **Atualização 3.4:** para migrar da 3.3, aplicar a migration `0009_v3_fluxos_pedidos.sql`, operar condições/pedidos e revisar o V3 antes de qualquer publicação, use primeiro o [`13-guia-3.4.md`](13-guia-3.4.md). Este guia continua válido para a infraestrutura de hospedagem.

> **Antes de começar:** Railway e OpenAI podem gerar despesas. Não contrate nada sem autorização da operação. O Supabase tem plano gratuito, mas confirme os limites atuais. O sistema continua funcional sem o Manus: GitHub, Railway, Supabase e OpenAI são serviços comuns, sem autenticação ou runtime proprietário do Manus.

## 1. O que será montado

```text
GitHub privado
   └── Railway: serviço api (Dockerfile, porta pública, HTTPS)
          ├── Supabase: PostgreSQL (dados) + Auth (login do painel)
          ├── OpenAI: modelo de linguagem usado pela Maria Clara
          └── volume /app/storage: fotos enviadas pelo painel
   └── Railway: serviço worker (sem porta pública, heartbeat)
```

O painel React é servido pela própria API. Não há um segundo serviço web para publicar. As migrations são aplicadas automaticamente na primeira inicialização do serviço `api`.

**Ainda não integrado nesta etapa:** o armazenamento de fotos usa um volume do Railway, não o Supabase Storage. O Supabase Storage pode ser ligado depois, sem mudar o restante da arquitetura. O WhatsApp real também não faz parte desta homologação.

## 2. GitHub privado a partir do ZIP

O ZIP é gerado com `git archive` e **não contém o diretório `.git`**. Portanto, logo após descompactar, a pasta `maria-clara` ainda não é um repositório Git: `git remote add` e `git push` não funcionam até você criar um repositório local. Escolha **uma** das opções abaixo.

### Opção A — terminal (Git Bash, WSL, macOS ou Linux)

1. Descompacte o ZIP e abra o terminal dentro da pasta `maria-clara` (a que contém `package.json`).
2. Inicialize o repositório e crie o primeiro commit:

```bash
git init
git add .
git commit -m "etapa 3.1"
git branch -M main
```

3. Crie uma conta em <https://github.com>, confirme o e-mail e clique em **New repository**. Use `maria-clara`, marque **Private** e não adicione README, `.gitignore` ou licença.
4. Conecte e publique, trocando `SEU-USUARIO`:

```bash
git remote add origin https://github.com/SEU-USUARIO/maria-clara.git
git push -u origin main
```

5. Se o GitHub pedir senha, use um **Personal Access Token** criado em **Settings → Developer settings → Personal access tokens**, nunca a senha da conta. O token aparece uma única vez.

### Opção B — GitHub Desktop (sem terminal)

1. Instale o **GitHub Desktop** em <https://desktop.github.com> e entre na sua conta.
2. No menu **File → New repository**, escolha o nome `maria-clara`, uma pasta local vazia e marque **Private**. Clique em **Create repository**. Feche o GitHub Desktop.
3. Descompacte o ZIP em outra pasta e copie **o conteúdo** da pasta `maria-clara` (não a pasta externa) para a pasta vazia criada pelo GitHub Desktop. Inclua o `.gitignore`; não copie `.env`, `storage/` nem `node_modules/` se existirem.
4. Abra o GitHub Desktop na pasta do repositório. Ele mostrará os arquivos como alterações. Escreva a mensagem `etapa 3.1`, clique em **Commit to main** e depois em **Publish repository**.
5. Na janela de publicação, mantenha **Keep this code private** marcado. Confirme que o repositório aparece como privado e que o `.env` não está na lista.

O histórico começa no primeiro commit criado por você; isso é esperado ao publicar a partir do ZIP. Se você já possui o repositório original clonado, use o fluxo normal de `git clone`/`git pull` em vez do ZIP.

## 3. Supabase: banco e login

1. Crie um projeto em <https://supabase.com>. Escolha uma região próxima do Brasil e guarde a senha do banco em local seguro.
2. Em **Project Settings → Database**, copie a string de conexão do **Session pooler** (porta `5432`, compatível com IPv4) ou, se o Railway tiver suporte a IPv6, a conexão direta. Ela se parece com:

```text
postgresql://postgres.SEU_PROJETO:SUA_SENHA@aws-0-REGIAO.pooler.supabase.com:5432/postgres
```

3. Em **Project Settings → API**, copie:
   - **Project URL** (algo como `https://xxxx.supabase.co`);
   - **anon public key** (pode ficar no frontend; é pública por definição);
   - **service_role key** apenas se uma integração futura precisar dela. **Ela nunca vai para o painel, para o navegador ou para o GitHub.**
4. Em **Authentication → Providers**, mantenha **Email** habilitado. Para o primeiro administrador, use **Authentication → Users → Add user**, informe nome, e-mail e uma senha forte, e confirme o usuário. Copie o **UID** do usuário.
5. As migrations criam a tabela `perfis` e ligam cada perfil ao usuário do Supabase pelo campo `auth_user_id`. Depois do primeiro deploy do serviço `api` (seção 4), abra **SQL Editor** e rode, trocando os três valores:

```sql
insert into public.perfis (nome, email, auth_user_id, papel, ativo)
values ('Nome do administrador', 'admin@suaoperacao.com.br', 'COLE-O-UID-DO-SUPABASE', 'admin', true)
on conflict (email) do update
  set auth_user_id = excluded.auth_user_id,
      papel = 'admin',
      ativo = true;
```

Sem esse vínculo, o login no Supabase funciona, mas a API responde **403 — usuário sem perfil ativo**. Esse é o comportamento esperado.

6. Ative backups do banco no plano escolhido e anote como restaurar. O Supabase não substitui uma política de backup da operação.

## 4. Railway: API

1. Crie uma conta em <https://railway.app> e um **New Project → Deploy from GitHub repo**. Autorize o GitHub e escolha o repositório privado `maria-clara`.
2. O Railway detecta o `Dockerfile`. A imagem define `ENTRYPOINT ["/app/docker-entrypoint.sh"]` e `CMD ["node", "apps/api/dist/server.js"]`: o entrypoint aplica migrations, seed e garante o administrador; só depois o CMD inicia a API. **Deixe o Start Command vazio** para usar esse CMD. Se precisar preencher, use `node apps/api/dist/server.js`; o ENTRYPOINT continua sendo executado antes.
3. Em **Variables**, cadastre as variáveis abaixo. Troque tudo que está entre `<>`; não invente valores comerciais.

| Variável | Valor obrigatório | Observação |
|---|---|---|
| `NODE_ENV` | `production` | Nunca use `development` na homologação. |
| `DATABASE_URL` | string do Supabase | Use a conexão do passo 3.2. |
| `DATABASE_SSL` | `true` | Obrigatório para o pooler do Supabase. |
| `AUTH_PROVIDER` | `supabase` | O painel passa a autenticar pelo Supabase. |
| `SUPABASE_URL` | Project URL | Sem barra no final. |
| `SUPABASE_ANON_KEY` | anon public key | Pública; não use a service_role. |
| `AUTH_JWT_SECRET` | 32+ caracteres aleatórios | Ainda exigido na inicialização; gere com `openssl rand -base64 48`. |
| `ADMIN_EMAIL` | e-mail do administrador | O entrypoint cria/atualiza o perfil local; use o mesmo e-mail do usuário Supabase para facilitar o vínculo. |
| `ADMIN_PASSWORD` | senha forte e única | Não use `troque-esta-senha`; o sistema bloqueia padrões em produção. |
| `ADMIN_NAME` | nome exibido | Ex.: `Operação Maria Clara`. |
| `APP_URL` | URL pública do Railway | Coloque depois de gerar o domínio; é usada pelo CORS. |
| `STORAGE_DIR` | `/app/storage` | Monte um volume nesse caminho (passo 4.5). |
| `OPENAI_API_KEY` | chave da OpenAI | Só no backend; nunca no frontend. |
| `OPENAI_MODEL` | `gpt-4.1-mini` ou modelo habilitado na conta | Confirme o nome exato no painel da OpenAI. |
| `TZ` | `America/Fortaleza` | Mantém datas e cadências no fuso da operação. |
| `LOG_LEVEL` | `info` | Aumente para `debug` apenas em investigação. |

4. Em **Settings → Networking**, clique em **Generate Domain**. O Railway fornece HTTPS automaticamente. Copie a URL e atualize `APP_URL` com exatamente essa origem, por exemplo `https://maria-clara-production.up.railway.app`. Não coloque barra no final.
5. Em **Settings → Volumes**, crie um volume montado em `/app/storage`. Sem ele, fotos enviadas podem desaparecer quando o serviço for recriado.
6. Em **Settings → Healthcheck**, use o caminho `/health`. O endpoint responde `200` quando a API e o banco estão disponíveis; responde `503` quando o banco falha.
7. Faça o deploy. Em **Deploy Logs**, procure `Migrations aplicadas`, `Municípios carregados`, `Administrador garantido` e a porta `3000`. Se a aplicação falhar antes disso, o log mostrará qual variável está faltando.

## 5. Railway: worker

1. No mesmo projeto, clique em **New → GitHub Repo** e escolha o mesmo repositório. Crie um segundo serviço.
2. Em **Settings → Deploy**, defina o **Start Command**:

```bash
node worker/dist/worker.js
```

3. Cadastre as mesmas variáveis de banco (`DATABASE_URL`, `DATABASE_SSL`) e adicione `SKIP_SETUP=true`. Assim o worker não repete migrations, seed e criação de administrador.
4. Não gere domínio público para o worker. Ele só precisa de saída para o banco.
5. Confira nos logs a mensagem `worker_iniciado` e, a cada minuto, `heartbeat`. O worker desta etapa é um processo contínuo de verificação; as automações comerciais entram nas etapas seguintes.

## 6. OpenAI

1. Crie uma chave em <https://platform.openai.com/api-keys>. Restrinja o uso ao projeto e guarde-a em local seguro.
2. Cadastre `OPENAI_API_KEY` somente nas variáveis do Railway. Não coloque a chave em `VITE_*`, no GitHub, no Supabase ou em mensagens.
3. O modelo é configurável por `OPENAI_MODEL`. O adaptador usa a **Responses API**; modelos que não suportam a API ou o formato de saída estruturada precisam ser testados antes da homologação.
4. Sem chave, o laboratório continua no modo simulado. O modo OpenAI é recusado com mensagem clara em vez de fingir uma resposta real.
5. **Qualidade do modelo real não validada nesta entrega:** não há chave real no ambiente de desenvolvimento. A homologação deve começar com conversas de teste e revisão humana antes de liberar atendimento.

## 7. Primeiro acesso ao painel

1. Abra a URL pública do Railway. A tela de login consulta `GET /api/v1/auth/config` e usa o Supabase quando `AUTH_PROVIDER=supabase`.
2. Entre com o e-mail e a senha criados em **Supabase → Authentication → Users**.
3. Se aparecer **“Seu perfil não permite esta ação”** ou **“Usuário sem perfil ativo”**, rode o SQL do passo 3.5 e confirme que `auth_user_id` é o UID correto.
4. O painel mostra Dashboard, Catálogo, Taxas, Inteligência e Laboratório. Comece pelo Laboratório, em modo simulado, para conferir as conversas sem afetar dados reais.
5. O laboratório usa leads sintéticos `is_teste=true`; ele não cria oportunidades, vendas ou follow-ups reais.

## 8. Migrations, atualizações e rollback

- **Primeira instalação:** o entrypoint aplica `supabase/migrations/0001_init.sql` até `0008_diagnostico_turno.sql`, carrega o seed idempotente e garante o administrador.
- **Nova versão:** faça push no GitHub; o Railway reconstrói e o entrypoint aplica somente migrations pendentes. O seed usa `on conflict do nothing` e não reativa ofertas desativadas pela operação.
- **Nunca** rode `npm run db:reset` em produção: ele recria o schema e apaga dados. O comando existe apenas para desenvolvimento local e exige `--force`.
- **Antes de atualizar:** faça backup no Supabase. Para reverter uma versão de aplicação, use **Deployments → Rollback** no Railway; migrations já aplicadas não são desfeitas automaticamente.
- **Consumo de IA:** a migration `0007` separa mensagens simuladas e reais e registra custo estimado mesmo em falhas ou bloqueios. O valor é uma estimativa configurável, não a fatura confirmada da OpenAI.

### Atualização da Etapa 3.2

A Etapa 3.2 não altera prompts, versões ativas, credenciais, configurações comerciais ou dados existentes. Ela adiciona a coluna `mensagens_teste.diagnostico` pela migration `0008_diagnostico_turno.sql` e corrige a autorização de ofertas/produtos, a intenção, o prompt dinâmico, o validador semântico, as ferramentas e o consumo.

1. No GitHub, envie o commit da Etapa 3.2 para a branch conectada ao Railway (por terminal ou GitHub Desktop).
2. No Railway, confirme o novo deploy da API e do worker. O entrypoint aplica somente a migration `0008` pendente e não recria o banco.
3. Antes do deploy, faça backup pelo Supabase. Para reverter a aplicação, use **Deployments → Rollback**; a coluna adicionada é compatível com a versão anterior e não precisa ser removida.
4. No Laboratório, repita o cenário Stone com faturamento de R$ 15 mil e cidade desconhecida. A resposta não deve recomendar T3 Smart da Ton; o diagnóstico do turno deve mostrar território desconhecido, próxima ação `esclarecer_cidade`, oferta bloqueada e apenas os blocos pertinentes.
5. Confirme que os prompts e as versões ativas continuam iguais aos anteriores. A tela Inteligência não é alterada pela 3.2.
6. O consumo do laboratório continua sendo estimativa configurável; não compare com a fatura da OpenAI sem ler os tokens reais retornados pelo provedor.

### Atualização da Etapa 3.3

A Etapa 3.3 não adiciona migration. O diagnóstico continua na coluna `mensagens_teste.diagnostico` da `0008_diagnostico_turno.sql`. A versão altera o validador semântico, a seleção de ferramentas, as restrições do turno, o fallback comercial, o prompt dinâmico e o painel do laboratório. Nenhum prompt V2 publicado, rascunho existente, credencial, configuração comercial ou dado é alterado.

1. No GitHub, envie o commit da Etapa 3.3 para a branch conectada ao Railway (terminal ou GitHub Desktop).
2. No Railway, confirme o novo deploy da API e do worker. O entrypoint não encontra migration pendente e mantém o banco como está.
3. Faça backup pelo Supabase antes do deploy. Para reverter a aplicação, use **Deployments → Rollback**; não há schema novo a desfazer.
4. No Laboratório, use o modo simulado e uma sessão nova. Envie “oi, quero uma máquina”. O diagnóstico deve mostrar informação geral `sim`, recomendação/oferta/execução `não`, próxima ação `coletar_faturamento` como pendência e a ferramenta `consultar_produtos` com catálogo informativo. A resposta pode explicar as maquininhas e perguntar como o cliente vende.
5. Envie “ainda não sei meu faturamento, estou começando agora”. A conversa deve continuar, sem resposta segura e sem `encaminhamentoHumano`; o perfil permanece indefinido e a qualificação pode seguir por outro caminho.
6. Repita com o modelo real configurado (`OPENAI_MODEL`, por exemplo `gpt-5.2` ou `gpt-4.1-mini`). Confira se a resposta não inventa taxas, descontos ou links e se o diagnóstico registra eventuais rejeições em `respostasRejeitadas`.
7. Confirme que a tela Inteligência continua com os mesmos prompts V2 e versões ativas. A 3.3 não publica rascunhos.
8. O consumo do laboratório continua sendo estimativa configurável; o diagnóstico mostra tokens e custo do turno, não a fatura da OpenAI.

### Vínculo do administrador com o Supabase Auth

O entrypoint executa `admin` em toda inicialização. A rotina procura o perfil pelo `ADMIN_EMAIL`; se ele já existe, **não altera `auth_user_id`** e retorna. O seed também não escreve na tabela `perfis`. Assim, reinícios e novos deploys preservam o vínculo com o usuário do Supabase, desde que `ADMIN_EMAIL` continue sendo o mesmo.

- Mantenha `ADMIN_RESET_PASSWORD=false` no dia a dia. Mesmo com `true`, a rotina atualiza apenas `senha_hash`, `papel` e `ativo`; o `auth_user_id` continua intacto.
- Não troque `ADMIN_EMAIL` sem necessidade: outro e-mail cria um segundo perfil local, sem remover o vínculo anterior.
- Depois de um deploy, confirme no SQL Editor:

```sql
select id, email, auth_user_id, papel, ativo
from public.perfis
where email = 'admin@suaoperacao.com.br';
```

O campo `auth_user_id` deve continuar igual ao UID mostrado em **Supabase → Authentication → Users**. Se estiver nulo, rode novamente o `insert ... on conflict` da seção 3.

## 9. Alternativa com Docker Compose

O Compose continua disponível para uma máquina com Docker, sem depender do Railway. Ele usa `NODE_ENV=production` de propósito: as credenciais padrão de desenvolvimento são bloqueadas. Por isso, **não use `cp .env.example .env` seguido de `docker compose up` sem trocar as credenciais** — a API recusará a inicialização.

Na pasta do projeto, gere um `.env` local com valores aleatórios:

```bash
sh scripts/preparar-compose.sh
docker compose up --build
```

O script cria `.env` com permissão `600`, gera `AUTH_JWT_SECRET`, `ADMIN_PASSWORD` e `POSTGRES_PASSWORD`, ajusta `DATABASE_URL` e imprime o e-mail e a senha do administrador **uma única vez**. Guarde essa senha. Se `.env` já existir, o script se recusa a sobrescrever; use `--force` apenas em ambiente local descartável.

Alternativa manual: copie `.env.example` para `.env` e troque, no mínimo, `AUTH_JWT_SECRET` (32+ caracteres aleatórios), `ADMIN_PASSWORD` (senha forte, diferente de `troque-esta-senha`), `POSTGRES_PASSWORD` (diferente de `maria_clara`) e o `DATABASE_URL` correspondente. O Compose usa `POSTGRES_PASSWORD` para criar o banco e montar a URL interna da API e do worker. Use na senha do PostgreSQL apenas letras, números, hífen e sublinhado, ou codifique caracteres especiais na URL; o script já gera um valor hexadecimal seguro.

Acesse `http://localhost:3000`. O serviço `api` executa migrations, seed e administrador; o `worker` roda separado com `SKIP_SETUP=true`, portanto não repete o setup. O Compose usa PostgreSQL local e volume `pgdata`. **Esta execução ainda não foi validada neste ambiente de sandbox**; registre o resultado na primeira máquina com Docker. O Railway é a alternativa principal deste guia.

## 10. Segurança e operação

- Mantenha o repositório **privado** e ative autenticação em dois fatores no GitHub, Railway, Supabase e OpenAI.
- Não use a `service_role` no navegador. O painel recebe apenas a `anon key` pública.
- Troque todas as senhas e chaves antes de liberar o acesso. O sistema bloqueia senhas padrão de desenvolvimento em produção.
- Restrinja o acesso ao painel à equipe e remova usuários desligados no Supabase Auth e na tabela `perfis`.
- Configure alertas de gasto na OpenAI e acompanhe o custo estimado do laboratório. Comece com limite mensal baixo.
- O `/health` é público e não expõe dados; não coloque informações sensíveis nele.
- Faça backup do banco antes de cada atualização e teste a restauração pelo menos uma vez.

## 11. Checklist de homologação

- [ ] Repositório privado no GitHub, sem `.env` ou chave commitada.
- [ ] Projeto Supabase criado, banco e Auth ativos, backup configurado.
- [ ] Usuário administrador criado no Supabase Auth e vinculado em `perfis.auth_user_id`.
- [ ] Serviço `api` no Railway com todas as variáveis, domínio HTTPS e `APP_URL` exato.
- [ ] Volume `/app/storage` montado.
- [ ] Logs mostram migrations, seed, administrador e API na porta 3000.
- [ ] `/health` responde `200` com `banco: ok`.
- [ ] Serviço `worker` iniciado com `SKIP_SETUP=true` e heartbeat nos logs.
- [ ] Chave OpenAI configurada apenas no backend; modelo confirmado.
- [ ] Login pelo Supabase funciona e o painel abre sem erro 403.
- [ ] Laboratório simulado executado; depois, uma conversa real controlada e revisada.
- [ ] Custos simulados e reais aparecem separados no laboratório.
- [ ] Cenário “oi, quero uma máquina” mostra informação geral liberada, oferta/execução bloqueadas e catálogo informativo.
- [ ] Cenário “ainda não sei meu faturamento” continua a conversa sem encaminhamento humano.
- [ ] Diagnóstico do laboratório exibe os quatro níveis de permissão e eventuais respostas rejeitadas.
- [ ] Nenhuma taxa, oferta, link ou condição comercial provisória foi publicada sem confirmação da operação.

## 12. Pendências que continuam abertas

| Pendência | Efeito na homologação |
|---|---|
| Supabase Storage | Fotos usam volume do Railway nesta etapa; migrar depois se a operação exigir CDN ou múltiplas instâncias. |
| Docker Compose real | O arquivo está pronto, mas a primeira execução em máquina com Docker ainda precisa ser registrada. |
| CI no GitHub | A suíte roda localmente; falta o workflow remoto. |
| Planilha oficial de taxas | Os 20 casos da calculadora ainda precisam ser conferidos antes de publicar taxas. |
| WhatsApp Business | Número, token e webhook não fazem parte desta etapa. |
| Qualidade da OpenAI real | Depende de chave e de uma bateria de conversas com revisão humana. |
| Valores comerciais definitivos | Permanecem parametrizáveis e pendentes de aprovação da operação. |
