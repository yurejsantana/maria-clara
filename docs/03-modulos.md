# Módulos, dependências e contratos

O backend é um monólito modular: um processo, mas com fronteiras claras entre domínios. Cada módulo expõe serviços tipados e só conversa com outro por interface, nunca acessando tabela alheia direto. Isso permite testar classificação, follow-up e cálculo de taxa sem subir o WhatsApp ou a OpenAI.

## Mapa de módulos

| Módulo | Responsabilidade | Depende de |
|---|---|---|
| `auth` | Login, sessão, papéis | `perfis` |
| `config` | Parâmetros, território, canais, horários | nenhum |
| `catalogo` | Produtos, mídias, ofertas e preços | `config` |
| `taxas` | Tabelas de taxa, vigência e calculadora | `config` |
| `leads` | Cadastro, qualificação, classificação e funil | `config`, `catalogo` |
| `conversas` | Histórico, janela 24h, pausa e intervenção | `leads` |
| `whatsapp` | Webhook, envio, mídia, templates e status | `conversas` |
| `ia` | Prompt, ferramentas, resposta e validação | `leads`, `catalogo`, `taxas`, `conversas` |
| `ton` | Oferta, objeções, link e confirmação de venda | `catalogo`, `taxas`, `ia` |
| `stone` | Pré-venda, território e encaminhamento | `config`, `leads`, `whatsapp` |
| `followup` | Cadências, agendamento e cancelamento | `leads`, `whatsapp` |
| `dashboard` | Indicadores e funis | todos os anteriores (leitura) |
| `laboratorio` | Simulação isolada | `ia`, `conversas` |
| `integracoes` | Eventos, n8n, investimento de tráfego | `config` |
| `lgpd` | Exportação, exclusão e auditoria | `leads`, `conversas` |
| `landing` | Página pública, formulário e captura de origem | `leads`, `config` |

## Grafo de dependências

```mermaid
flowchart TD
  AUTH[auth] --> CONFIG[config]
  CONFIG --> CAT[catálogo]
  CONFIG --> TAX[taxas]
  CAT --> LEADS[leads]
  TAX --> LEADS
  LEADS --> CONV[conversas]
  CONV --> WA[whatsapp]
  LEADS --> IA[ia]
  CAT --> IA
  TAX --> IA
  CONV --> IA
  IA --> TON[ton]
  IA --> STONE[stone]
  WA --> STONE
  LEADS --> FU[follow-up]
  WA --> FU
  TON --> DASH[dashboard]
  STONE --> DASH
  FU --> DASH
  LEADS --> DASH
  IA --> LAB[laboratório]
  CONV --> LAB
  CONFIG --> INT[integrações]
  LEADS --> LGPD[lgpd]
  CONV --> LGPD
```

A seta indica "usa". Nenhum módulo de domínio importa `whatsapp` diretamente; todos publicam em uma interface `Mensageria` com implementações `WhatsAppReal` e `Simulada`. É essa fronteira que garante o isolamento do laboratório.

## Autenticação e perfis

Login pelo Supabase Auth (e-mail e senha, com convite do administrador). O backend valida o JWT com a chave pública do projeto e busca o perfil em `perfis`. Sem perfil ativo, a resposta é 403 mesmo com token válido.

Papéis: `admin` administra usuários, configurações e credenciais; `gestor` edita catálogo, taxas, prompts e acompanha tudo; `atendente` lê conversas, pausa a IA e intervém, sem alterar preço ou taxa.

Rotas: `POST /auth/login` (proxy opcional), `POST /auth/logout`, `GET /auth/me`, `GET/POST/PATCH /usuarios`.

## Configurações

Parâmetros em `configuracoes` com validação por chave. Alteração gera registro em auditoria com valor anterior e novo. A leitura é cacheada em memória por 60 segundos; a escrita invalida o cache via evento interno.

Agrupamentos: comunicação (debounce, intervalo, limite de mensagens), comercial (limite de faturamento, desconto, parcelas), território (cidades e UF), canais (telefones oficiais), IA (modelo, tokens, temperatura), LGPD (retenção).

Rotas: `GET /configuracoes`, `PUT /configuracoes/:chave`, `GET/POST/PATCH/DELETE /cidades`, `GET/POST/PATCH /canais`.

## Catálogo

Produtos com código estável (`t3_smart`, `t3`, `t2`, `t1`), prioridade comercial e status. Mídias ficam no bucket `produtos`, com marcação `oficial` para a foto que a IA pode enviar. Ofertas guardam valor de tabela, desconto, parcelas, link e cupom.

A regra de desconto é única: o percentual incide sobre `valor_tabela` da oferta. O backend recusa desconto acima de 100% e recusa qualquer alteração de taxa por esse caminho.

Rotas: `GET/POST/PATCH /produtos`, `POST /produtos/:id/midias`, `DELETE /midias/:id`, `GET/POST/PATCH /ofertas`, `GET /ofertas/vigentes`.

## Taxas e calculadora

Consulta por plano, bandeira, prazo, modalidade, parcelas e data. A resposta inclui o percentual e a fonte. Se não houver linha vigente, o retorno é `null` explícito; nunca um valor padrão inventado.

A calculadora recebe valor bruto, modalidade e parcelas, devolve taxa, valor da taxa e valor líquido, com arredondamento bancário em centavos. O cálculo é feito em `packages/core/taxas.ts` e coberto por testes de mesa.

Rotas: `GET /taxas`, `POST /taxas`, `PATCH /taxas/:id`, `POST /taxas/importar`, `GET /taxas/exportar`, `POST /calculadora`.

A importação aceita CSV com cabeçalho fixo e valida cada linha antes de gravar; linha inválida não entra e o relatório aponta a posição do erro.

## Leads e CRM

Cadastro automático no primeiro contato, com telefone, campanha e identificadores de atribuição. Atualização manual pelo painel é permitida, com auditoria.

A classificação roda em código após cada extração de faturamento. O estágio muda por regra de transição, não por texto livre do modelo. `tipo_cliente` e `intencao` definem se o contato é comercial, suporte ou cliente existente; a origem do anúncio não reclassifica quem já é cliente.

Rotas: `GET /leads` (filtros por perfil, estágio, campanha, período, cidade), `GET /leads/:id`, `PATCH /leads/:id`, `POST /leads/:id/reclassificar`, `POST /leads/:id/perda`, `GET /leads/:id/timeline`.

`POST /leads/:id/reclassificar` existe para correção manual autorizada. Exige justificativa, grava em auditoria e não apaga a classificação anterior, que fica no histórico.

## Conversas

Lista de conversas com última mensagem, status da IA, perfil e tempo na etapa. A abertura carrega o histórico paginado e a memória atual.

Pausa da IA grava `status_ia = 'pausada'` e motivo. A retomada reagenda o turno se houver mensagem não respondida. A intervenção humana envia mensagem pelo mesmo gateway, marcada como `humana` para a IA não duplicar resposta.

Rotas: `GET /conversas`, `GET /conversas/:id`, `GET /conversas/:id/mensagens`, `POST /conversas/:id/pausar`, `POST /conversas/:id/retomar`, `POST /conversas/:id/mensagens`, `GET /eventos` (SSE).

## WhatsApp

Webhook público em `/webhooks/whatsapp`, sem JWT, com validação de assinatura. Envio interno em `services/whatsapp`. Template aprovado é obrigatório fora da janela de 24 horas.

O gateway respeita o throughput e o limite diário informados pela Meta para o número e trata erro 131047 (janela expirada) mudando para template.

Rotas internas: `POST /webhooks/whatsapp`, `GET /webhooks/whatsapp` (verificação), `POST /admin/whatsapp/teste`.

## IA

O orquestrador recebe um lead e devolve um plano de resposta. A chamada é uma por turno, com ferramentas síncronas e saída estruturada.

Entradas: últimas 20 mensagens, resumo, memória, estágio, perfil, oferta vigente, versão de prompt ativa, objeções detectadas e trechos da base.

Saídas: mensagens, atualização de qualificação com confiança e próxima ação (`continuar`, `encerrar`, `encaminhar_stone`, `pausar_humano`).

Rotas: `GET /ia/prompts`, `POST /ia/prompts`, `POST /ia/prompts/:id/versoes`, `POST /ia/prompts/:id/ativar`, `GET /ia/objecoes`, `POST /ia/objecoes`, `POST /ia/testar` (laboratório).

## Ton

Fluxo de venda com estágios próprios. O módulo monta a oferta a partir do catálogo e das taxas vigentes, verifica se o link já pode ser enviado e registra a venda quando o pagamento é confirmado.

A confirmação de pagamento não vem da Meta. O MVP registra manualmente pelo painel ou por webhook do checkout, quando houver. O sistema nunca marca `pago` sem confirmação explícita.

Rotas: `GET /ton/oferta/:leadId`, `POST /ton/leads/:id/link`, `POST /ton/leads/:id/venda`, `PATCH /vendas/:id`, `GET /vendas`.

## Stone

Pré-venda com validação territorial antes de qualquer apresentação. Cidade fora do território encerra o fluxo Stone e envia o canal oficial, sem criar oportunidade.

Dentro do território, coleta estabelecimento, preferência e disponibilidade, monta a notificação e envia ao WhatsApp do backoffice. O envio é único por lead e confirmado por `wamid`.

Rotas: `POST /stone/leads/:id/oportunidade`, `GET /stone/oportunidades`, `PATCH /stone/oportunidades/:id`, `POST /stone/oportunidades/:id/reenviar` (admin).

## Follow-up

Cadências com passos, atraso em horas e tipo de mensagem. O agendamento é criado ao entrar no estágio, cancelado nas condições do PRD e recalculado quando o cliente responde.

O scheduler roda a cada minuto, respeita horário comercial e feriados e nunca dispara fora da janela permitida. Mensagem fora da janela de 24 horas usa template.

Rotas: `GET/POST/PATCH /followup/cadencias`, `POST /followup/cadencias/:id/passos`, `GET /followup/agendamentos`, `POST /followup/agendamentos/:id/cancelar`, `GET /followup/historico`.

## Landing page

Página pública em `/`, servida como estático pelo mesmo domínio. O formulário envia nome e WhatsApp, valida o telefone, grava `utm_*` e `ctwa_clid` e cria o lead com origem de campanha. Depois do envio, o visitante é levado ao WhatsApp com mensagem inicial.

O endpoint é público, com rate limit por IP, honeypot e validação de payload. Não usa autenticação nem serviço externo de marketing.

Rotas: `GET /` (página), `POST /api/v1/landing/leads`.

## Dashboard

Indicadores calculados por consultas agregadas, com filtro de período e campanha. Resultados confirmados e estimativas ficam separados: `vendas_ton.status = 'pago'` conta como confirmado; link enviado conta como estimativa.

Rotas: `GET /dashboard/resumo`, `GET /dashboard/funil`, `GET /dashboard/conversao`, `GET /dashboard/trafego`, `GET /dashboard/comissoes`.

Cálculo de CPL e CAC usa `investimento_trafego` dividido por leads e vendas do período. Sem investimento lançado, o indicador vem nulo, não zero.

## Laboratório

Cria um lead com `is_teste = true` e telefone sintético (`teste:<uuid>`), abre uma sessão e permite conversar com a mesma versão de prompt da produção. A resposta passa pelo orquestrador real, mas a implementação de mensageria é simulada.

A tela mostra as mensagens fragmentadas com os intervalos configurados, a classificação calculada, os campos extraídos, as ferramentas chamadas e os erros de validação.

O laboratório não cria follow-up real, não envia ao backoffice e não chama a Meta. Os testes de integração verificam essa garantia com um mock que falha se o gateway real for instanciado.

Rotas: `POST /laboratorio/sessoes`, `GET /laboratorio/sessoes/:id`, `POST /laboratorio/sessoes/:id/mensagens`, `POST /laboratorio/sessoes/:id/reiniciar`, `DELETE /laboratorio/sessoes/:id`.

## Integrações

Eventos de saída são gravados em `eventos_integracao` antes do envio (padrão outbox) e entregues ao n8n com assinatura HMAC. Falha gera retentativa com backoff exponencial até cinco tentativas.

Entradas do n8n usam `chave_idempotencia` obrigatória. Evento repetido retorna 200 sem reprocessar.

Rotas: `POST /integracoes/investimento`, `POST /integracoes/eventos/:tipo`, `GET /integracoes/eventos`, `POST /integracoes/eventos/:id/reprocessar`.

## Convenções da API

Base em `/api/v1`. Autenticação `Authorization: Bearer <jwt>` exceto webhooks. Erros no formato `application/problem+json` com `type`, `title`, `status`, `detail` e `traceId`.

Paginação por cursor (`?cursor=&limite=`) para conversas e mensagens, e por página para catálogo e taxas. Datas em ISO 8601 com fuso `-03:00`.

POST com efeito externo aceita `Idempotency-Key`. O backend guarda a chave por 24 horas e devolve a mesma resposta em repetição.

Limite de 120 requisições por minuto por usuário e 600 por minuto por IP nos webhooks. O webhook tem limite próprio, separado do painel, para não derrubar o atendimento durante picos de anúncio.

## Fronteiras que não podem ser violadas

O módulo `ia` não escreve direto em `leads`; devolve uma proposta de atualização que o serviço de leads valida e aplica. O módulo `ton` não calcula desconto; lê a oferta vigente. O módulo `stone` não envia mensagem sem passar pelo gateway, para que `is_teste` seja sempre respeitado. O dashboard só lê. Nenhum módulo importa `pg` fora de `packages/db`.
