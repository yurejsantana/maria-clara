# Critérios de aceitação — Etapa 1

Verificação em 8 de dezembro de 2026, no ambiente local com PostgreSQL 16, API compilada em `localhost:8787` e painel servido pela própria API. A suíte terminou com **39 testes aprovados, nenhuma falha**.

## Critérios do plano revisado

| # | Critério | Situação | Evidência |
|---|---|---|---|
| 1 | T3 Smart a R$ 191,88 com 25% resulta em R$ 143,91, sem código alterado | **Verificado** | `tests/comercial.test.ts` e card do T3 Smart na captura `etapa-1-catalogo-produtos.webp` |
| 2 | Alterar desconto para 20% muda o valor final e registra auditoria | **Verificado** | Teste “oferta publicada gera versão imutável ao ser alterada”: R$ 200 com 10% vira R$ 180, com 20% vira R$ 160; auditoria em `oferta.atualizada` |
| 3 | Taxa sobreposta é rejeitada com mensagem clara | **Verificado** | HTTP 409 em `etapa-1-http.txt` e alerta na captura `etapa-1-taxa-sobreposta.webp` |
| 4 | Taxa fora da vigência retorna vazio, não padrão | **Verificado** | Teste “taxa fora da vigência não aparece como vigente”: taxa publicada em 2030 não aparece em 2029 e aparece em 2030; consulta `vigentes` filtra por data |
| 5 | Importação com linha inválida grava as válidas e aponta a rejeitada | **Verificado** | HTTP 207 com 1 importada e 1 rejeitada em `etapa-1-http.txt`; teste correspondente |
| 6 | Calculadora confere com a planilha da operação em 20 casos | **Parcial** | Seis casos automatizados e conferência manual de R$ 1.000 a 1,99% (R$ 19,90 de taxa e R$ 980,10 líquidos). A planilha oficial da operação ainda não foi fornecida; os 20 casos ficam pendentes de conferência humana |
| 7 | Admin edita preço, taxa e parâmetro pelo painel; atendente não | **Verificado** | Fluxo HTTP do admin cria, edita e desativa produto, publica oferta e recebe 409/422; teste “atendente não edita produto nem parâmetro” cria um perfil de atendente e confirma 403 nas duas rotas |

## Requisitos adicionais da operação

| # | Requisito | Situação | Como foi atendido |
|---|---|---|---|
| 1 | Cadastrar, editar, ativar e desativar produtos, fotos, características, benefícios, preços, descontos, cupons e links pelo painel | **Verificado** | Catálogo com abas de produtos, ofertas, cupons e histórico; upload local de fotos ou vínculo por URL; CRUD completo na API |
| 2 | Prioridade comercial configurável, T3 Smart inicialmente principal | **Verificado** | Campo `prioridade` editável; seed mantém T3 Smart em 1 e a interface destaca “principal” |
| 3 | Taxas por plano, bandeira, modalidade, parcelas, faixa de faturamento, prazo, promoção e vigência | **Verificado** | Editor de taxas com todos os campos, incluindo faixa de faturamento opcional; API `/api/v1/faixas`; CSV inclui `faixa_id` |
| 4 | Estados de rascunho, publicação e inativação; provisório só em simulação | **Verificado** | Enum `estado_publicacao`, trigger de `ativo`, badges no painel e bloqueio de publicação sem link; taxas e ofertas nascem em rascunho |
| 5 | Calculadora com precisão decimal e regras determinísticas | **Verificado** | `decimal.js` em `packages/core/src/dinheiro.ts`; arredondamento comercial; testes de taxa, oferta e cupom |
| 6 | Histórico sem alterar condições de ofertas apresentadas ou vendas registradas | **Verificado** | `ofertas_versoes` grava snapshot imutável na publicação; alterações posteriores criam nova versão; `vendas_ton` referencia a versão e as condições |
| 7 | Migrations, seeds e reinicializações não restauram configuração antiga nem reativam oferta desativada | **Verificado** | Seed usa `on conflict do nothing` e `not exists` sem reativar; testes específicos para oferta inativada e configuração alterada |
| 8 | Validação tipada dos parâmetros com limites e regras | **Verificado** | Registry em `packages/shared/src/configuracoes.ts`; API responde 422 com mensagem em português; captura `etapa-1-configuracao-validacao.webp` |
| 9 | Impedir uso público em produção com credenciais padrão | **Verificado** | `packages/core/src/credenciais.ts` e guarda no boot da API; teste “produção é bloqueada com credenciais padrão” |
| 10 | Interface administrativa moderna, limpa, intuitiva e responsiva em pt-BR | **Verificado** | Capturas de catálogo, ofertas, cupons, taxas, configurações e dashboard; layout responsivo com sidebar e tabelas adaptáveis |

## Requisitos de entrega

| Item | Situação |
|---|---|
| Código-fonte completo e atualizado | Entregue no ZIP e no commit desta etapa |
| Migrations incrementais | `supabase/migrations/0003_comercial.sql` |
| Evidências visuais | Arquivos `etapa-1-*.webp` nesta pasta |
| Evidências dos testes, incluindo regressão da Etapa 0 | `etapa-1-testes.txt` (39/39) |
| Checklist dos critérios | Este arquivo |
| `ESTADO.md` atualizado | Atualizado para “Etapa 1 concluída” |
| ZIP completo com instruções | `maria-clara-etapa-1.zip` na raiz do projeto |
| Commit versionado | Registrado ao final da etapa |

## Pendências registradas

1. **Planilha oficial de taxas:** os percentuais continuam em rascunho e precisam ser conferidos pela operação antes de qualquer publicação.
2. **Docker Compose:** a primeira subida real continua pendente; o sandbox não possui Docker.
3. **CI no GitHub:** o workflow existe, mas ainda não foi executado em um repositório remoto.
4. **Supabase:** a autenticação real pelo Supabase não foi configurada; o modo local segue funcional.
