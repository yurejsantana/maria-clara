# Maria Clara — 3.6.0-fix.3 (vigência das taxas)

Base: ZIP original 3.6.0-fix.2, SHA-256
`5e7f69642136b42c0e9887f93fae0df681c18bddfefc81e964f3dd2e51c2deca`.

## Diagnóstico e alterações

- PostgreSQL DATE podia chegar como objeto JavaScript Date, incorretamente convertido com String(data).slice(0, 10). O cadastro também devolvia timestamps completos, incompatíveis com inputs date e com o esquema de atualização. As quatro colunas de data de taxas agora saem do repositório explicitamente como YYYY-MM-DD (ou null). A edição parcial e o CSV também usam esse formato.
- Central de Prontidão e motor de IA usam o mesmo predicado de taxa vigente (publicada, ativa, dentro dos períodos). A consulta SQL exige os mesmos critérios. A verificação de condições comerciais do catálogo também normaliza corretamente DATE.
- O dia comercial usa America/Fortaleza, e não a virada UTC. A homologação fixa o dia no início de cada cenário e usa a mesma data nos turnos e no carregamento de fontes para o auditor. Datas de logs e timestamps continuam em UTC.
- Mantida a regra original do PostgreSQL: vigência geral [início, fim), isto é, o fim é o primeiro dia fora de vigência. Fim da promoção é inclusivo. A tela de taxas explicita o comportamento. Para vigorar inclusive até 31/12, o fim da vigência deve ser 01/01 do ano seguinte (se a fonte comercial confirmar essa condição). Não alteramos as datas cadastradas.
- Não foram alterados preços, percentuais, catálogo comercial, prompts, classificação Ton/Stone, permissões, links, orçamento, regras de homologação, configurações de produção ou migrações.
- Snapshots de taxas novos passam a representar datas como dias civis; snapshots históricos não são regravados.
- Mantido o número 3.6.0 no package.json para preservar compatibilidade; fix.3 identifica este pacote de correções, não uma migração.

## Validação executada

- npm ci — dependências instaladas.
- npm run typecheck — passou (API e web).
- npm test — 232 testes, 232 aprovados, 0 reprovados, 0 ignorados. Banco PostgreSQL isolado, versão 19 beta do pacote embedded-postgres, Node 24.24.0. O CI original usa PostgreSQL 16 e Node 22; executar também no CI antes de publicar.
- npm run build — passou (web, API e worker).
- Testes novos: datas DATE/ISO, data inválida, limites de vigência/promoção, estados, virada da meia-noite do Cariri, formulário e integração real com PostgreSQL (criação, edição parcial, listagem, filtro vigente, Central de Prontidão, CSV e data inválida).
- A homologação paga com OpenAI e o ambiente de produção não foram executados nem alterados. A suíte testa homologação com simulações/mocks; não certifica conversão comercial ou aprovação dos 30 cenários reais.

## Atualizar pelo GitHub sem deploy

Preferencial: aplicar o arquivo maria-clara-3.6.0-fix.3.patch em um clone local do repositório que esteja na versão fix.2. O patch não inclui arquivos de ambiente, banco ou dependências instaladas.

1. Confirme que a árvore de trabalho está limpa (`git status`). Faça backup do banco e mantenha o commit de produção identificado.
2. Crie uma branch a partir da versão atual (não aplique diretamente em main se o deploy automático estiver configurado).

```bash
git switch -c hotfix/vigencia-taxas
git apply --check /caminho/maria-clara-3.6.0-fix.3.patch
git apply /caminho/maria-clara-3.6.0-fix.3.patch
git diff --stat
git status
npm ci
npm run typecheck
npm run build
```

3. Rode `npm test` com um banco EXCLUSIVAMENTE de teste (nunca use DATABASE_URL de produção; a suíte pode resetar o schema). A CI do GitHub prepara esse banco automaticamente. Revise as mudanças e envie somente a branch.

```bash
git add apps packages tests package.json docs/HOTFIX-3.6.0-fix.3.md
git commit -m "fix: normalizar datas e unificar vigencia comercial"
git push -u origin hotfix/vigencia-taxas
```

4. Abra o pull request para main; aguarde o CI. Não faça merge até autorizar o deploy. Se git apply --check falhar, não force: compare a versão exata do repositório com a base.
5. Alternativa sem terminal: no GitHub, crie a branch hotfix/vigencia-taxas; extraia o ZIP e substitua/adiciona exclusivamente os arquivos listados abaixo, nos mesmos diretórios. Abra um PR e aguarde o CI. Não envie o ZIP inteiro para dentro do repositório.

### Arquivos do hotfix

- `apps/api/src/comercial/servico.ts`
- `apps/api/src/homologacao/servico.ts`
- `apps/api/src/ia/servico.ts`
- `apps/api/src/prontidao/servico.ts`
- `apps/api/src/routes/catalogo.ts`
- `apps/api/src/routes/ofertas.ts`
- `apps/api/src/routes/taxas.ts`
- `apps/web/src/lib/datas.ts`
- `apps/web/src/pages/Catalogo.tsx`
- `apps/web/src/pages/Taxas.tsx`
- `package.json`
- `packages/core/src/index.ts`
- `packages/db/src/repos/taxas.ts`
- `tests/comercial.test.ts`
- `packages/core/src/datas-comerciais.ts` (novo)
- `tests/datas-comerciais.test.ts` (novo)
- `docs/HOTFIX-3.6.0-fix.3.md` (novo)

## Após aprovar a publicação (por decisão do responsável)

1. Rebuild/redeploy do backend e frontend da mesma revisão pelos mecanismos existentes. Não executar seed, reset ou modificar taxas manualmente. Não há nova migração.
2. Atualizar a interface (Ctrl+F5), abrir Taxas e conferir datas, estado e percentuais originais.
3. Editar uma taxa preservando suas condições; confirmar que salva e não aparece o erro AAAA-MM-DD.
4. Abrir Central de Prontidão e clicar em Atualizar: as taxas ativas, publicadas e vigentes devem ser contadas. Se alguma continuar pendente, conferir o início/fim geral, o período promocional e o estado do registro. Não desativar validações.
5. No laboratório, testar uma dúvida de taxa de um cliente Ton qualificado e conferir a ferramenta consultar_ofertas_e_taxas. Confirmar que não apresenta valores não autorizados.
6. Rodar primeiro uma homologação pequena de cenários ligados a taxas. Se não houver falhas de cadastro/vigência, avançar para a bateria de 30. Se reprovar, exportar o JSON para investigar os motivos individualmente.
7. Em caso de regressão, voltar ao commit anterior com o mecanismo de rollback do seu provedor. O hotfix não modifica o schema.

Nenhum deploy ou push foi feito neste trabalho.
