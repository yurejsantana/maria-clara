# Arquitetura técnica definitiva

A plataforma é um monólito modular em TypeScript: uma API, um worker e um banco PostgreSQL. A Maria Clara conversa pelo WhatsApp Cloud API oficial, pensa pela OpenAI Responses API e executa toda regra comercial em código determinístico. n8n entra apenas como camada opcional de integração, nunca no caminho crítico. Tudo roda em contêineres próprios, com variáveis de ambiente, e continua funcionando sem qualquer serviço do Manus.

Esta escolha troca a arquitetura "Edge Functions + n8n" sugerida no PRD por um backend próprio. O motivo é operacional: debounce de mensagens, envio espaçado, follow-up agendado e controle de concorrência exigem processos de longa duração, timers persistentes e locks por lead. Funções serverless não mantêm timers entre invocações e têm limite de tempo por execução.

## Decisões estruturantes

| # | Decisão | Escolha | Motivo |
|---|---|---|---|
| D1 | Runtime do backend | Node.js 22 + TypeScript + Fastify | Um processo contínuo resolve webhook, fila, envio e agendamento; tipagem compartilhada com o frontend |
| D2 | Banco e fila | PostgreSQL 16 + pg-boss | Um único componente persistente; jobs com atraso, retentativa e chave única sem precisar de Redis |
| D3 | IA | OpenAI Responses API atrás de um orquestrador próprio | Controle de prompt, ferramentas, validação de saída e custo; sem framework de agentes |
| D4 | WhatsApp | Cloud API oficial da Meta, integração direta | Requisito do PRD; sem intermediário que gere dependência ou custo por mensagem |
| D5 | Automação | n8n self-hosted, opcional | Atende ao PRD para fluxos de integração, sem virar dependência do núcleo |
| D6 | Frontend | React 19 + Vite + Tailwind + shadcn/ui | SPA estática, hospedável em qualquer CDN ou no próprio servidor |
| D7 | Autenticação | Supabase Auth (GoTrue) com JWT verificado no backend | Padrão aberto, self-hostable; troca possível por autenticação própria |
| D8 | Arquivos | Supabase Storage (compatível com S3) | Fotos de produto, áudios e regulamentos; bucket privado para mídia de conversa |
| D9 | Configuração | Tabelas `configuracoes`, catálogo e taxas | Preço, taxa e parâmetro mudam sem deploy |
| D10 | Regras de negócio | Código determinístico no backend | Classificação, território, desconto e elegibilidade não dependem do modelo |
| D11 | Implantação | Docker Compose em VPS, ou Render/Railway/Fly.io | Infraestrutura comum, sem serviço proprietário |
| D12 | Observabilidade | Pino + Sentry (ou GlitchTip self-hosted) | Log estruturado e erro rastreável sem lock-in |

## Componentes

```mermaid
flowchart LR
  ADS[Anúncios Meta] --> WA[WhatsApp Cloud API]
  WA -->|webhook assinado| API[API Fastify]
  UI[Painel React] -->|REST + JWT| API
  API --> DB[(PostgreSQL 16)]
  API --> ST[(Storage S3)]
  API --> Q[[pg-boss]]
  Q --> WK[Worker de turno]
  WK --> OAI[OpenAI Responses API]
  WK --> DB
  WK -->|texto, imagem, áudio| WA
  API -.opcional.-> N8N[n8n self-hosted]
  N8N -->|notificação| BO[WhatsApp backoffice]
  API -->|relatórios e alertas| N8N
```

**Painel (SPA).** Consome somente a API. Guarda o token do Supabase Auth, renova sessão e nunca recebe chave da OpenAI, token da Meta ou senha do banco. Serve as telas de dashboard, conversas, CRM, catálogo, taxas, inteligência, follow-up, laboratório e configurações.

**API (Fastify).** Expõe `/api/v1`, valida JWT, aplica papéis, recebe webhooks da Meta, grava eventos e enfileira trabalho. Não chama a OpenAI dentro do webhook: responde 200 em menos de um segundo e deixa o turno para o worker.

**Worker.** Consome a fila, executa o turno da IA, envia mensagens na cadência configurada, dispara follow-ups e processa a notificação ao backoffice. É o único processo que fala com a OpenAI e com o endpoint de envio da Meta.

**Scheduler.** Rotina interna do worker que a cada minuto busca `followup_agendamentos` vencidos e os enfileira com chave idempotente. O banco é a fonte da verdade; a fila é apenas o mecanismo de execução. Se o processo cair, nada se perde: o reconciliador reenfileira o que estiver pendente.

**PostgreSQL.** Guarda leads, conversas, mensagens, catálogo, taxas, configurações, versões de prompt, agendamentos, oportunidades e logs. É também o armazenamento da fila do pg-boss.

**Storage.** Três buckets: `produtos` (leitura pública para fotos oficiais), `conversas` (privado, mídia recebida e áudios gerados) e `documentos` (regulamentos e tabelas, privado).

**n8n.** Recebe eventos de negócio por webhook autenticado e executa tarefas acessórias: consolidar investimento de tráfego, enviar resumo diário ao gestor, sincronizar planilha. Se estiver fora do ar, vendas, atendimento e follow-up continuam.

## Caminho de uma mensagem

1. O cliente envia uma mensagem. A Meta chama `POST /webhooks/whatsapp`.
2. A API valida `X-Hub-Signature-256` com o app secret, calcula o hash do payload e grava em `webhook_eventos`. Hash repetido é descartado.
3. Cada mensagem é gravada em `mensagens` com `wamid` único. Status de entrega e leitura atualizam a mesma linha.
4. A API atualiza `conversas.janela_expira_em` para 24 horas após a última entrada e agenda o job `turno:{lead_id}` com atraso de 5 a 8 segundos. Um novo job com a mesma chave substitui o anterior, o que produz o agrupamento.
5. O webhook responde 200. Nenhuma chamada à OpenAI acontece nessa etapa.
6. Quando o job vence, o worker adquire o lock do lead, carrega memória, estágio, oferta vigente e últimas mensagens.
7. O worker monta o prompt (base + marca + estágio + objeções relevantes + trechos da base de conhecimento) e chama a Responses API com as ferramentas permitidas.
8. O modelo devolve um JSON com até três mensagens, campos extraídos e a próxima ação. O worker valida o JSON contra o schema.
9. O validador determinístico aplica minúsculas, confere números contra as taxas vigentes, bloqueia pedido de dados sensíveis e limita o tamanho.
10. O worker grava a classificação calculada em código, atualiza o estágio e agenda cada mensagem de saída com intervalo de 1 a 4 segundos.
11. O job de envio chama a Graph API. O `wamid` retornado é gravado e os status chegam depois pelo webhook.
12. Se o cliente escrever antes de uma mensagem pendente sair, a mensagem é cancelada e o turno é recalculado com o contexto novo.

Latência típica: 6 a 10 segundos entre a última mensagem do cliente e a primeira resposta. O tempo depende do modelo e do tamanho do prompt.

## Por que não usar Edge Functions como núcleo

Edge Functions executam por invocação e têm limite de tempo. Não mantêm um timer de 6 segundos esperando o cliente terminar de digitar, nem um agendamento para daqui a três dias. Daria para simular com `pg_cron` e chamadas encadeadas, mas o resultado teria mais peças móveis e menos controle de concorrência.

A arquitetura mantém o Supabase no papel de banco gerenciado, autenticação e storage. Se a operação quiser sair do Supabase, o PostgreSQL padrão e o GoTrue self-hosted cobrem as mesmas funções. O código não usa SDK proprietário no servidor: fala SQL com `pg` e valida JWT com `jose`.

## PostgreSQL como fila

O pg-boss cria suas tabelas no schema `pgboss` e oferece jobs com `startAfter`, `retryLimit`, `singletonKey` e arquivamento. A operação prevista é de uma única empresa, com dezenas a poucas centenas de conversas por dia. Esse volume cabe com folga em um PostgreSQL pequeno.

A fila não substitui o banco como fonte da verdade. Todo agendamento comercial existe primeiro em `followup_agendamentos`; o job carrega apenas o `id` do agendamento. Reenfileirar depois de uma queda é seguro porque o envio é idempotente pelo status do agendamento e pelo registro em `mensagens`.

Se o volume passar de algumas dezenas de milhares de jobs por dia, a troca para Redis + BullMQ fica restrita à camada `queue`, que expõe `enqueue`, `schedule` e `cancel`.

## Camada de inteligência

A IA não é um agente autônomo com navegador e shell. É um modelo que redige a resposta e extrai dados dentro de um contrato fechado.

**Composição do prompt.** Blocos independentes e versionados: identidade e tom, regras de comunicação, módulo da marca, estágio do funil, biblioteca de objeções acionada por palavra-chave e trechos da base de conhecimento recuperados por busca textual. A montagem é registrada em log com os IDs de versão usados.

**Ferramentas.** Somente leitura de catálogo, taxas e oferta, mais ações controladas: registrar qualificação, validar território, agendar follow-up, preparar encaminhamento Stone e encerrar conversa. Nenhuma ferramenta aceita URL, SQL ou texto livre para execução.

**Saída.** JSON com `mensagens[]`, `qualificacao{}` e `proxima_acao`. A API da OpenAI é chamada com `json_schema` estrito, então a resposta já chega validável.

**Validação.** O modelo não decide classificação, desconto, território ou elegibilidade. Esses cálculos rodam em código depois da extração. Percentuais citados são conferidos contra a tabela `taxas`; valor fora da lista bloqueia o envio e gera nova tentativa com instrução corretiva. Se a segunda tentativa falhar, o turno é marcado para revisão humana e o cliente recebe uma resposta neutra.

**Memória.** Três níveis: últimas 20 mensagens literais, resumo rolante da conversa e fatos estruturados em `leads.memoria`. A memória é por lead, não por conversa, para preservar o histórico em retornos futuros.

## WhatsApp Cloud API

A integração usa a Graph API versão fixa no `.env` (por exemplo `v23.0`), número dedicado e app na Meta Business. Pontos que o código precisa tratar:

- **Assinatura.** Rejeitar payload sem `X-Hub-Signature-256` válido.
- **Idempotência.** `wamid` é chave única; a Meta reenvia webhooks quando não recebe 200.
- **Janela de 24 horas.** Mensagens livres só saem dentro da janela aberta pelo cliente. Fora dela, apenas templates aprovados.
- **Mídia.** Download exige token; o arquivo é copiado para o bucket `conversas` porque a URL da Meta expira.
- **Status.** `sent`, `delivered`, `read` e `failed` atualizam `mensagens.status`; falha permanente pausa o envio para o lead.
- **Áudio.** A resposta em voz é gerada por TTS da OpenAI em OGG/Opus e enviada como nota de voz. O texto equivalente fica registrado.
- **Qualidade do número.** O painel mostra o `quality_rating` e o limite de mensagens por dia devolvidos pela Meta, para agir antes de um bloqueio.

## Papel do n8n

O n8n não processa conversa, não chama a OpenAI e não decide nada comercial. Ele executa três fluxos exportáveis em JSON:

1. **Investimento de tráfego.** Puxa gasto diário do Meta Ads ou de uma planilha e grava em `investimento_trafego` por uma API autenticada.
2. **Resumo gerencial.** Recebe um evento diário do backend e envia consolidado ao gestor.
3. **Sincronização auxiliar.** Espelha oportunidades Stone em uma planilha, quando a operação pedir.

Se o n8n for desligado, esses três itens param e o atendimento segue. A notificação ao backoffice é feita pelo próprio worker, com registro de `wamid` e status, porque é parte do fluxo comercial e precisa de garantia de entrega.

## Frontend

O painel é uma SPA com rotas protegidas por papel. A sessão vem do Supabase Auth; o perfil e as permissões vêm de `perfis`. Consultas usam TanStack Query, formulários usam React Hook Form com Zod, tabelas usam TanStack Table e gráficos usam Recharts.

A interface segue o PRD: sidebar com os módulos, verde como cor de destaque, tipografia Inter, cartões com borda discreta, sem gradientes. A landing page é uma página estática servida pelo mesmo domínio, com formulário que cria lead e abre a conversa no WhatsApp. Datas são formatadas em `America/Fortaleza` e valores em `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`.

Atualização da caixa de entrada usa SSE em `/api/v1/eventos` com eventos `mensagem`, `status` e `lead`. SSE evita dependência do Realtime do Supabase e funciona atrás de proxy comum.

## Implantação

Três ambientes: local, homologação e produção. Homologação usa um número de teste da Meta e um projeto Supabase separado; nenhum dado real circula nele.

Um VPS com 2 vCPU, 4 GB de RAM e 50 GB de disco atende o MVP. O `docker-compose.yml` sobe `api`, `worker`, `postgres` e `caddy`; `n8n` fica em perfil opcional. TLS é automático pelo Caddy.

```yaml
services:
  api:
    build: .
    command: node dist/server.js
    env_file: .env
    depends_on: [postgres]
  worker:
    build: .
    command: node dist/worker.js
    env_file: .env
    depends_on: [postgres]
  postgres:
    image: postgres:16
    volumes: [pgdata:/var/lib/postgresql/data]
  n8n:
    image: n8nio/n8n
    profiles: [automacao]
```

CI no GitHub Actions roda lint, typecheck, testes e build em cada pull request. Deploy é `docker compose pull && docker compose up -d` via SSH, ou automático pelo Render/Railway.

## Estrutura do repositório

```
maria-clara/
├── apps/
│   ├── api/                 # Fastify: rotas, webhooks, serviços
│   └── web/                 # React + Vite
├── packages/
│   ├── core/                # regras: classificação, território, formatação, validação
│   ├── db/                  # cliente pg, repositórios, migrations
│   └── shared/              # tipos e schemas Zod compartilhados
├── worker/                  # consumidores pg-boss, scheduler
├── supabase/migrations/     # SQL versionado
├── n8n/                     # workflows JSON
├── docs/                    # esta especificação
├── docker-compose.yml
└── .env.example
```

## Stack e versões

| Tecnologia | Versão | Papel | Licença |
|---|---|---|---|
| Node.js | 22 LTS | Runtime | MIT |
| TypeScript | 5.x | Linguagem | Apache-2.0 |
| Fastify | 5.x | API HTTP | MIT |
| React | 19.x | Interface | MIT |
| Vite | 6.x | Build do frontend | MIT |
| Tailwind CSS | 4.x | Estilo | MIT |
| shadcn/ui + Radix | atual | Componentes | MIT |
| PostgreSQL | 16 | Banco | PostgreSQL License |
| pg-boss | 10.x | Fila | MIT |
| OpenAI SDK | 5.x | IA | Apache-2.0 |
| n8n | 1.x | Automação opcional | Sustainable Use License |
| Caddy | 2.x | Proxy e TLS | Apache-2.0 |

## Alternativas descartadas

| Alternativa | Por que não |
|---|---|
| n8n como motor do atendimento | Regras críticas ficariam em nós visuais, sem testes unitários, versionamento de código e controle fino de concorrência |
| Edge Functions para webhook e turno | Sem timers persistentes e com limite de execução; debounce e follow-up ficariam frágeis |
| Redis + BullMQ desde o início | Mais um serviço para operar sem ganho no volume previsto |
| LangChain ou similares | Abstração desnecessária para um único fluxo com ferramentas fixas; dificulta auditoria do prompt |
| Banco NoSQL | Relações entre lead, conversa, oferta, taxa e venda pedem integridade referencial |
| WhatsApp não oficial (Baileys) | Risco de bloqueio do número e violação das políticas da Meta; o PRD exige a API oficial |
| Multi-tenant desde o MVP | Complexidade sem demanda; o modelo já separa dados por operação e permite evolução |

## Revisão 1.1

Dez ajustes foram incorporados sem mudar a stack: laboratório antecipado, território em três estados com base do IBGE, roteamento de clientes existentes, restrição de sobreposição de taxas, landing page, identidade como assistente virtual da operação, receptivo 24 horas, autonomia do administrador e independência total do Manus. O detalhe está em `10-revisao-1.1.md`.

## O que precisa estar pronto antes do código

A arquitetura está fechada. A implantação depende de informações externas listadas em `05-pendencias.md`: número e app na Meta, chave da OpenAI, telefones oficiais, links de contratação, fotos dos equipamentos e tabelas completas de taxas. Nenhuma delas muda a estrutura descrita aqui.
