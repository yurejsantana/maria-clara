# Maria Clara — 3.6.0-fix.4

Base: ZIP 3.6.0-fix.3. Referência: relatório da homologação rápida e583f3ab-ebfd-4ce3-a1eb-2379faf63dfb (8/10 cenários aprovados, um cenário crítico de preço reprovado e um erro de timeout na consulta de taxas).

## Alterações

1. Simulador de cliente: dados fixos coerentes com o perfil Ton/Stone e território; correção determinística de divergências de faturamento/cidade quando identificáveis; histórico limitado.
2. Objeções de preço: progressão econômica T3 Smart → T3 → T2 → T1, respeitando modelo explicitamente pedido, orçamento e consulta autorizada de preço.
3. Contatos: consulta e validação de canal oficial por marca e finalidade; rejeita atribuição de telefone à marca incorreta.
4. Fotos: entrega de mídia oficial cadastrada, coerência do texto com anexo e prevenção de reenvio involuntário.
5. Repetição: instruções e proteção contra respostas idênticas no provedor OpenAI; fallback seguro sem reiterar o mesmo texto quando possível.
6. Homologação: verificações críticas baseadas em evidências (link efetivamente enviado, taxa consultada e citada, alternativa consultada, mídia entregue e contato correto); preservação de conversas parciais quando há falha de infraestrutura.
7. Resiliência: timeout cobre leitura do corpo HTTP; tentativa adicional limitada para falhas transitórias, respeitando orçamento de chamadas; sem retry para erros de autenticação ou quota.

Regras comerciais, limites de faturamento, território, catálogo e valores comerciais existentes preservados. Não há migração nova nem alteração de configuração de produção exigida por este hotfix. Não há geração de preço, taxa, link ou contato fictício.

## Verificação

- Regressão automatizada completa com PostgreSQL de teste: 240 testes, 240 aprovados, 0 falhas; 8 testes novos de regressão.
- A homologação real com OpenAI, catálogo e banco da instalação não foi executada neste ambiente. A aprovação da suíte local não equivale à aprovação da homologação comercial. Validadores textuais são heurísticos, não prova de conversão ou veracidade universal.

## Atualização via GitHub (sem deploy)

1. Confirme que o repositório está na versão fix.3 e sem alterações locais.
2. Crie branch de revisão: `git switch -c hotfix/3.6.0-fix.4`
3. Copie o patch para fora do repositório, depois execute `git apply --check /caminho/maria-clara-3.6.0-fix.4.patch`.
4. Se a checagem passar, execute `git apply /caminho/maria-clara-3.6.0-fix.4.patch`.
5. Revise `git diff`. Execute a instalação de dependências conforme lockfile, `npm run typecheck`, `npm run build` e `npm test` usando banco isolado de teste (TEST_DATABASE_URL), nunca produção.
6. Adicione apenas os arquivos do hotfix, faça commit e envie a branch após verificar se workflows do GitHub não farão deploy automático. Abra PR para revisão, sem merge automático.
7. Rode nova homologação rápida no ambiente de testes após atualização controlada. Verifique também objeções, consulta de taxas, fotos reais e contatos; compare com o relatório anterior. Autorize produção somente após aprovação operacional.

Alternativa: use o ZIP como fonte completa; não substitua arquivos de ambiente, credenciais ou dados persistentes. Não foi efetuado push, merge ou deploy.
