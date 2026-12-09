# Operação sem o Manus

A plataforma não usa nenhum recurso exclusivo do Manus em tempo de execução. O código fica no repositório da operação, roda em contêineres próprios, usa PostgreSQL padrão, autenticação aberta e APIs diretas da Meta e da OpenAI. Cancelar a assinatura não interrompe atendimento, follow-up ou acesso ao painel.

## Mapa de dependências

| Recurso | Quem fornece | Depende do Manus? | Como trocar |
|---|---|---|---|
| Código-fonte | Repositório GitHub da operação | Não | — |
| Banco | Supabase ou PostgreSQL próprio | Não | `DATABASE_URL` |
| Autenticação | Supabase Auth (GoTrue) ou auth própria | Não | Troca do provedor JWT |
| Arquivos | Supabase Storage, S3 ou MinIO | Não | `STORAGE_*` |
| IA | OpenAI | Não | Camada `ia` |
| WhatsApp | Meta | Não | `META_*` |
| Automação | n8n self-hosted | Não | Opcional |
| Hospedagem | VPS, Render, Railway ou Fly.io | Não | Docker |
| Landing page | Estático no mesmo domínio | Não | `apps/web` |
| Monitoramento | Sentry ou GlitchTip | Não | `SENTRY_DSN` |

Nenhuma biblioteca do Manus entra no `package.json`, nenhum token do Manus é usado e nenhuma automação fica hospedada na plataforma.

## Opções de hospedagem

**Opção A, recomendada para o MVP.** Supabase gerenciado (banco, auth e storage) mais API e worker em um VPS com Docker Compose. Menos manutenção de banco, backup automático e painel do Supabase para consultas.

**Opção B.** Supabase self-hosted completo em um VPS maior, com a mesma stack. Exige administrar backup, atualização e storage, mas elimina a assinatura do Supabase.

**Opção C.** PostgreSQL próprio, GoTrue em contêiner, MinIO para arquivos e API/worker no mesmo host. É a alternativa com mais trabalho e mais controle.

As três usam o mesmo código e as mesmas migrations. A diferença está no `.env`.

## Variáveis de ambiente

| Variável | Obrigatória | Função |
|---|---|---|
| `NODE_ENV` | sim | `production` ou `development` |
| `PORT` | sim | Porta da API |
| `APP_URL` | sim | URL pública do painel |
| `DATABASE_URL` | sim | Conexão PostgreSQL |
| `SUPABASE_URL` | sim | Projeto Supabase |
| `SUPABASE_ANON_KEY` | sim | Login no frontend |
| `SUPABASE_SERVICE_ROLE_KEY` | sim | Escrita no backend, nunca no frontend |
| `JWT_AUDIENCE` | sim | Validação do token |
| `STORAGE_BUCKET_PRODUTOS` | sim | Fotos públicas |
| `STORAGE_BUCKET_CONVERSAS` | sim | Mídia privada |
| `OPENAI_API_KEY` | sim | IA |
| `OPENAI_MODEL` | sim | Modelo |
| `META_APP_SECRET` | sim | Assinatura do webhook |
| `META_VERIFY_TOKEN` | sim | Verificação do webhook |
| `META_ACCESS_TOKEN` | sim | Envio |
| `META_PHONE_NUMBER_ID` | sim | Número |
| `META_GRAPH_VERSION` | sim | Versão da Graph API |
| `ENCRYPTION_KEY` | sim | Criptografia de campos sensíveis |
| `BACKOFFICE_PHONE` | sim | WhatsApp do backoffice |
| `N8N_WEBHOOK_URL` | não | Integração opcional |
| `N8N_HMAC_SECRET` | não | Assinatura dos eventos |
| `SENTRY_DSN` | não | Monitoramento |
| `TZ` | sim | `America/Fortaleza` |

Nenhuma variável vai para o Git. O `.env.example` traz apenas nomes e comentários.

## Instalação

1. Clonar o repositório privado (se partiu do ZIP, siga a seção 2 de `12-guia-implantacao.md` para criar o repositório local).
2. Para Docker Compose, gerar `.env` seguro com `sh scripts/preparar-compose.sh`; para instalação manual, copiar `.env.example` e preencher as variáveis com as credenciais da operação.
3. Criar o banco e rodar `npm run db:migrate`.
4. Rodar `npm run db:seed` para configurações, catálogo e taxas iniciais.
5. Criar o primeiro usuário no Supabase Auth e vinculá-lo em `perfis` com papel `admin`.
6. Executar `docker compose up -d --build` (o entrypoint da imagem aplica migrations, seed e administrador; o worker usa `SKIP_SETUP=true`).
7. Conferir `GET /health` e abrir o painel.
8. No app da Meta, apontar o webhook para `https://dominio/webhooks/whatsapp` com o `verify_token`.
9. Inscrever o número no app e testar uma mensagem real.
10. Rodar o teste de fumaça do laboratório antes de liberar tráfego.

O tempo de instalação em um servidor novo é de cerca de uma hora, sem contar a aprovação do app na Meta.

## Landing page

A página pública é construída junto com o painel e servida pelo mesmo processo, em `/`. Não depende de CMS, serviço de marketing ou conta externa. O formulário grava o lead pela API e abre o WhatsApp.

O domínio e o certificado são os mesmos do painel. O conteúdo fica em arquivos versionados no repositório, editáveis sem banco.

## Backup

O banco é o ativo mais importante. A rotina diária faz `pg_dump` comprimido, envia para armazenamento externo (S3, Backblaze ou outro servidor) e mantém 30 cópias diárias, 12 semanais e 12 mensais.

Arquivos do bucket `conversas` são sincronizados diariamente com `rclone`. Fotos de produto e regulamentos entram no mesmo processo.

O RPO é de 24 horas e o RTO é de 2 horas. Se a operação exigir RPO menor, o PostgreSQL pode ser configurado com replicação contínua ou point-in-time recovery no Supabase.

A restauração é testada uma vez por mês em ambiente limpo, com registro do tempo gasto. Backup que nunca foi restaurado não conta como backup.

## Exportação de dados

O comando `npm run exportar -- --destino ./export` gera um pacote com:

- dump SQL completo;
- CSV por tabela, em UTF-8;
- JSON de leads com conversas e mensagens;
- cópia dos arquivos do storage;
- `manifesto.json` com data, versão do esquema e contagem de linhas.

O pacote abre em qualquer ferramenta de planilha ou banco. Não há formato proprietário.

## Monitoramento

Três níveis: `GET /health` para o processo, tabela `logs_auditoria` para ações, e Sentry para exceções. Um monitor externo (UptimeRobot ou similar) verifica o healthcheck a cada minuto e alerta por e-mail e WhatsApp.

Alertas configurados: API fora do ar por dois minutos, fila com mais de 50 jobs parados, falha de envio acima de 5% em uma hora, qualidade do número em vermelho, gasto diário de IA acima do teto e nenhum lead novo em horário de pico.

## Atualização e reversão

Deploy é feito por tag. O pipeline builda a imagem, roda migrations e sobe os contêineres. A versão anterior fica disponível para rollback imediato da aplicação; migrations destrutivas só entram depois de duas versões sem uso.

Janela de atualização recomendada: madrugada, fora do horário de pico de anúncios. Atualização de emergência pode ser feita a qualquer momento, com pausa da fila e retomada após o healthcheck.

## Custos recorrentes

| Item | Ordem de grandeza |
|---|---|
| VPS 2 vCPU e 4 GB | R$ 60 a R$ 150 por mês |
| Supabase Pro | US$ 25 por mês, ou self-hosted |
| OpenAI | Variável; teto mensal configurável |
| WhatsApp Cloud API | Conforme tabela vigente da Meta |
| Domínio | R$ 40 a R$ 60 por ano |
| Monitoramento | Gratuito na faixa inicial |

O custo de IA é o mais sensível ao volume. O sistema registra tokens e custo por turno, o que permite calcular o custo por conversa antes de escalar o tráfego.

## Checklist de saída do Manus

- [ ] Código no GitHub da operação, com histórico completo.
- [ ] Nenhuma dependência, token ou serviço do Manus no projeto.
- [ ] Variáveis de ambiente documentadas e configuradas fora do Manus.
- [ ] Banco em conta da operação, com backup testado.
- [ ] App da Meta na Business Account da operação.
- [ ] Chave da OpenAI na conta da operação.
- [ ] Domínio e DNS sob controle da operação.
- [ ] Usuários administradores criados com e-mail da operação.
- [ ] Documentação de instalação, operação e manutenção revisada.
- [ ] Exportação completa testada.
- [ ] Runbook de incidentes impresso ou acessível fora do Manus.
- [ ] Equipe treinada para editar preço, taxa, prompt e cadência.

## Se um fornecedor falhar

Queda da OpenAI: a IA pausa, o cliente recebe uma resposta de espera e a fila fica preservada. A troca de provedor é feita na camada `ia`.

Queda da Meta: o webhook para de receber e o envio falha. O sistema registra a falha, tenta novamente e alerta. A operação pode pausar o tráfego pago até o retorno.

Queda do Supabase: a API e o worker ficam sem banco. A restauração usa o backup mais recente em um PostgreSQL novo, com troca de `DATABASE_URL`.

Queda do servidor: o `docker compose` sobe em outra máquina com o mesmo `.env` e o backup. O tempo depende do último backup e da propagação de DNS.
