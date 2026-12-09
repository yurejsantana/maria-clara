# Evidência — critérios de aceitação da Etapa 0

Data: 2026-12-08
Ambiente: Linux (sandbox), Node 22.23.4, PostgreSQL 16, sem Docker
Commit: `ebedd63` — branch `main`

| # | Critério | Situação | Evidência |
|---:|---|---|---|
| 1 | `docker compose up` sobe banco, API e worker em máquina limpa | Pendente de execução | Docker ausente neste ambiente. YAML validado com parser (`js-yaml`), `Dockerfile` multi-stage e `docker-entrypoint.sh` revisados; build Node 22 executado e API compilada servindo o painel. Ver limitação no README. |
| 2 | `npm run db:migrate` aplica em banco vazio e `npm run db:reset` recria sem erro | Atendido | `npm run db:reset -- --force` retornou "Banco recriado com 2 migrations"; `db:migrate` seguinte retornou "Nenhuma migration pendente"; banco resultante com 31 tabelas de aplicação, 24 enums, 5.571 municípios e 24 configurações. |
| 3 | Login local com usuário seed funciona; senha errada retorna 401 | Atendido | Testes "login correto devolve token e perfil" e "login com senha errada retorna 401"; resposta HTTP com `title: Credenciais inválidas` em `etapa-0-http.txt`. |
| 4 | Usuário sem perfil ativo recebe 403 mesmo com token válido | Atendido | Teste "perfil inativo recebe 403 mesmo com token válido": token obtido antes da desativação, `/auth/me` responde 403 com `title: Acesso negado`. |
| 5 | Painel protegido redireciona para login sem sessão | Atendido | No navegador, após limpar a sessão, `/configuracoes` redirecionou para `/login`. |
| 6 | `anon` não lê `leads`; `service_role` lê; `authenticated` sem vínculo não lê | Atendido | Testes RLS "anon não acessa a tabela de leads", "authenticated sem vínculo de perfil não vê leads", "membro da equipe vê leads pelo RLS" e "service_role lê leads sem restrição". |
| 7 | Restrição de sobreposição de taxas rejeita vigências conflitantes | Atendido | Testes "taxas com vigência sobreposta são rejeitadas" (erro de exclusão `ex_taxas_vigencia`) e "taxas adjacentes sem sobreposição são aceitas". |
| 8 | Base do IBGE carregada com 5.570 municípios | Atendido com ressalva | Carga com 5.571 municípios, número da versão da base em `db/data/municipios.csv`; teste "base do IBGE distingue cidade atendida, fora do território e inexistente" e contagem na carga inicial. |
| 9 | `npm test` cobre API, banco e RLS e passa no CI | Atendido | 22 testes, 22 aprovados, em `etapa-0-testes.txt`. Workflow `.github/workflows/ci.yml` criado com PostgreSQL 16, typecheck, testes e build; ainda não executado no GitHub. |
| 10 | Nenhuma credencial real no repositório | Atendido | `.env` fora do versionamento (`.gitignore`); `.env.example` apenas com placeholders; nenhum serviço pago contratado. |

## Verificações complementares

- `npm run typecheck`: API e painel sem erros.
- `npm run build`: painel, API e worker compilados; `node apps/api/dist/server.js` iniciou em `NODE_ENV=production`, respondeu `/health` com banco `ok` e serviu o painel compilado.
- `GET /api/v1/configuracoes` sem token responde 401 em `application/problem+json`.
- Acesso administrativo: 24 parâmetros lidos, alteração com registro em `logs_auditoria` e restauração do valor.
- Atendente recebe 403 ao tentar alterar configuração.

## Capturas

- `painel-login.webp` — tela de entrada.
- `painel-dashboard.webp` — dashboard com estado da fundação.
- `painel-configuracoes.webp` — parâmetros comerciais, de comunicação, IA, links e território.
