# Etapa 3.2 — checklist de aceitação

Atualizado em: 2026-12-09

## Requisitos da etapa

- [x] Auditoria da causa raiz antes das alterações, registrada em `etapa-3.2-diagnostico.md`.
- [x] Backend como fonte de verdade de classificação, território, intenção, elegibilidade, permissão de oferta, produtos, descontos e próxima ação.
- [x] Cliente Stone não recebe recomendação Ton enquanto a classificação é válida.
- [x] Território Stone desconhecido prioriza `esclarecer_cidade`.
- [x] Intenção contextual sem confundir intenção inicial com compra confirmada.
- [x] Suporte, cancelamento, relacionamento, contratação adicional e nova contratação preservados.
- [x] Prompts dinâmicos por base/identidade/comunicação, estágio, marca e objeção.
- [x] Perfil indefinido prioriza qualificação; Stone/Ton só quando pertinentes.
- [x] Prompts V2 editáveis no banco preservados.
- [x] Validador bloqueia recomendação incompatível sem preços ou taxas.
- [x] Diferenciação entre informação geral, menção de marca, recomendação e oferta.
- [x] Correção com resposta segura e motivo registrado.
- [x] Naturalidade: sem confirmações repetitivas, elogios artificiais ou perguntas redundantes.
- [x] Pedido de preço não exige nova autorização quando o perfil é elegível.
- [x] Consumo reduzido sem economia fictícia; comparação estática documentada.
- [x] Fórmula de custo auditada: moeda R$, entrada, saída e cache configurável.
- [x] Laboratório exibe fatos, classificação, intenção, território, funil, próxima ação, motivo, permissões, blocos, ferramentas, bloqueios, tokens e custo.
- [x] Inspeção individual por turno.
- [x] Isolamento do laboratório preservado.
- [x] 14 cenários obrigatórios cobertos.
- [x] Respostas simuladas adversariais comprovam o bloqueio do backend.
- [x] Nenhum efeito externo produzido pelo laboratório.
- [x] Prompts, banco, credenciais, infraestrutura e configurações comerciais preservados.
- [x] Migration incremental `0008_diagnostico_turno.sql`.
- [x] Documentação atualizada.
- [x] Instruções de atualização GitHub/Railway sem credenciais.
- [x] Commit versionado e ZIP completo.
- [x] Etapa 4 não iniciada.

## Validação técnica

| Verificação | Resultado | Evidência |
|---|---|---|
| Typecheck | 0 erros | `etapa-3.2-typecheck.txt` |
| Testes | 87/87 aprovados | `etapa-3.2-testes.txt` |
| Build | concluído | `etapa-3.2-build.txt` |
| Migration 0008 no banco dev | coluna `diagnostico jsonb` criada | saída do `psql` registrada na entrega |
| Comparação de composição | 16.137 → 9.299 tokens estimados (−42,4%) | `etapa-3.2-tokens.json` |
| Inspeção visual do laboratório | painel com blocos, ferramentas, pendências, tokens e custo | `etapa-3.2-laboratorio.webp` |
| `git diff --check` | sem erros | execução local |
| Segredos no worktree | nenhum `.env` não versionado | execução local |

## Ressalvas

- A qualidade do modelo OpenAI real não foi validada; não há chave neste ambiente.
- A comparação de tokens é estática (caracteres/4), não medição de faturamento.
- A migration `0008` ainda precisa ser aplicada no Supabase de produção pelo entrypoint no próximo deploy.
- O Docker Compose e o CI remoto continuam pendentes de execução em ambiente da operação.
