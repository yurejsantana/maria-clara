# Checklist da Etapa 3.1 — revisão da inteligência e homologação

Data: 2026-12-09

Status: **implementada, testada e documentada; aguardando homologação com credenciais reais e aprovação da operação.** A Etapa 4 não foi iniciada.

## Requisitos solicitados

| # | Requisito | Implementação | Verificação | Resultado |
|---|---|---|---|---|
| 1 | Extração real no modo OpenAI, com saída estruturada e validada; regex só no simulado | `ProvedorOpenAI.extrairFatos` usa JSON schema em `text.format`; `sanitizarFatosIA` valida tipos, enums e limites; `ProvedorSimulado` mantém regex | `tests/openai.test.ts`, `tests/inteligencia.test.ts` e teste de higienização tipada | Atendido |
| 2 | `extrair_informacoes` incorpora argumentos, atualiza memória, respeita correções e reavalia classificação, intenção e território | Ferramenta com argumentos validados; memória mesclada; reavaliação determinística antes da resposta | Testes de múltiplas ferramentas, fatos atualizados e reclassificação | Atendido |
| 3 | Validação comercial contextual: cliente, produto, plano, bandeira, modalidade, parcelas, faturamento, prazo, promoção e vigência; bloquear contexto errado e oferta vencida/futura/inativa/rascunho | `packages/core/src/ia/validacao.ts` recebe o contexto autorizado e compara todos os campos; ofertas são filtradas por publicação/vigência | Testes de contexto, oferta em rascunho, vencida e incompatível | Atendido |
| 4 | Links e contatos somente publicados, ativos, validados, vigentes e compatíveis; URL exata, sem prefixo; distinguir contratação de canal oficial; contratação depende da etapa | Validador de URL por igualdade; tipos de link e canal; autorização de contratação condicionada ao estágio | Testes de URL exata, prefixo rejeitado, canal oficial e estágio | Atendido |
| 5 | Calculadora sem percentual arbitrário; taxa autorizada por identificador/combinação; hipóteses identificadas; validar líquido | Ferramenta consulta `taxaId`/combinação, aplica faixa e confere resultado; hipótese marcada como não oficial | Testes de calculadora, faixa e valor líquido | Atendido |
| 6 | Consumo com histórico/tamanho do prompt, chamadas, ferramentas, correções, tokens e simultaneidade; separar simulado/real; registrar custo em falha/bloqueio | `estimarCustoMaximoTurno`, reservas por sessão, `mensagens_teste.simulado`, `usoMensal(modo)`, persistência em falha | Testes de orçamento, custo em bloqueio e consumo separado | Atendido |
| 7 | Testes de integração do adaptador OpenAI com HTTP simulado: ferramentas, fatos, reclassificação, continuação, autenticação, timeout, limites e respostas incompletas | `tests/openai.test.ts` com `fetchImpl` simulado no formato Responses API | Suíte dedicada; saída em `etapa-3.1-openai-http.txt` | Atendido no adaptador; **não prova a qualidade do modelo real** |
| 8 | Preparação para homologação: GitHub privado, Railway API/worker, Supabase PostgreSQL/auth/storage, OpenAI, Docker alternativo, env, migrations, persistência, health checks, HTTPS, isolamento, guia para leigo | `docs/12-guia-implantacao.md`; login Supabase no painel; `/api/v1/auth/config`; Dockerfile/entrypoint/CLI admin; `SKIP_SETUP`; volume; checklist | Revisão de código, typecheck, build e validação do guia | Atendido com ressalvas: Storage ainda local e nenhuma credencial real usada |

## Requisitos transversais

- [x] Nenhuma regra de negócio foi alterada sem autorização.
- [x] O sistema não depende do Manus em runtime.
- [x] Nenhum serviço pago foi contratado e nenhuma credencial real foi configurada.
- [x] Valores comerciais não confirmados continuam parametrizáveis e pendentes.
- [x] Identidade visual preservada; nenhuma tela nova foi inventada.
- [x] Etapa 4 não foi iniciada.
- [x] `.env`, chaves, `storage/` e artefatos locais continuam fora do Git.
- [x] Documentação não foi duplicada; o guia concentra a homologação.

## Correções da revisão do ZIP

- [x] O `Dockerfile` define `ENTRYPOINT` para migrations, seed e administrador antes do `CMD` da API.
- [x] O worker mantém `SKIP_SETUP=true` e não repete o setup.
- [x] O Compose exige `POSTGRES_PASSWORD` e o script gera credenciais aleatórias, compatíveis com `NODE_ENV=production`.
- [x] O guia cobre a primeira publicação a partir do ZIP, com terminal ou GitHub Desktop.
- [x] `garantirAdmin` preserva `auth_user_id`; há teste com e sem atualização de senha.

## Evidências finais

| Evidência | Arquivo |
|---|---|
| Typecheck | `docs/evidencias/etapa-3.1-typecheck.txt` |
| Testes (79/79) | `docs/evidencias/etapa-3.1-testes.txt` |
| Build | `docs/evidencias/etapa-3.1-build.txt` |
| Conversas e consumo separado | `docs/evidencias/etapa-3.1-conversas.txt` |
| Adaptador OpenAI com HTTP simulado | `docs/evidencias/etapa-3.1-openai-http.txt` |
| Guia de implantação | `docs/12-guia-implantacao.md` |
| Login do painel | `docs/evidencias/etapa-3.1-login.png` |
| Laboratório com consumo separado | `docs/evidencias/etapa-3.1-laboratorio.png` |

## Ressalvas e pendências

1. **Qualidade do modelo OpenAI real:** não há chave neste ambiente. Os testes provam o contrato HTTP, o parsing, a validação e a continuação, não a qualidade das respostas de um modelo real. A homologação deve começar com conversas controladas e revisão humana.
2. **Supabase Storage:** as fotos usam `storage/` local ou volume `/app/storage` do Railway. A interface está preparada para migrar, mas a integração com o bucket ainda não foi implementada.
3. **Supabase Auth real:** o painel e a API estão prontos, mas o primeiro projeto, usuário e vínculo `perfis.auth_user_id` precisam ser validados na homologação.
4. **Docker Compose:** o Dockerfile e o entrypoint foram corrigidos e o build fora de contêiner passou; a primeira execução real do Compose continua pendente porque o sandbox não possui Docker.
5. **CI remoto:** o workflow existe, mas ainda não foi executado em um repositório GitHub.
6. **Calculadora:** os 20 casos continuam sem conferência contra a planilha oficial; taxas seguem em rascunho e não podem ser publicadas para atendimento real antes disso.
7. **WhatsApp:** número, token, webhook e Meta Business não fazem parte desta etapa.

## Regressão

A suíte completa cobre as Etapas 0 a 3.1: autenticação local, RLS, configurações, usuários, migrations, seed, catálogo, taxas, regras comerciais, inteligência, laboratório, consumo e o adaptador OpenAI simulado. Nenhum teste anterior foi removido.
