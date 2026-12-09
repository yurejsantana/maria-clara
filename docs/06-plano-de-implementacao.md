# Plano de implementação

A ordem foi revisada para validar a inteligência comercial antes de conectar o WhatsApp real. O laboratório entra na etapa 3, junto com o orquestrador, e os fluxos Ton e Stone são testados simulados na etapa 4. O número da Meta só é necessário na etapa 5.

São 10 etapas e 53 dias de desenvolvimento para um desenvolvedor sênior, cerca de 11 semanas com revisões.

## Resumo

| Etapa | Entrega | Dias | Depende de | Portão |
|---|---|---:|---|---|
| 0 | Fundação: repositório, banco, auth, layout, deploy | 4 | — | Ambiente executável e testes verdes |
| 1 | Catálogo, taxas e configuração | 5 | 0 | Valores e taxas conferidos |
| 2 | Regras comerciais e clientes existentes | 5 | 1 | Regras aprovadas |
| 3 | Inteligência e laboratório | 8 | 1, 2 | Conversa simulada aprovada |
| 4 | Fluxos Ton e Stone simulados | 6 | 3 | Venda e encaminhamento simulados |
| 5 | WhatsApp real e conversas | 7 | 3, 4 | Mensagem real e inbox |
| 6 | Follow-up | 5 | 4, 5 | Cadência sem duplicidade |
| 7 | Landing page | 3 | 2, 5 | Lead capturado com origem |
| 8 | CRM e dashboard | 5 | 4, 6, 7 | Indicadores conferem |
| 9 | Segurança, LGPD e piloto | 5 | todas | Piloto aprovado |

## Etapa 0 — Fundação

**Entregáveis.** Monorepo com `apps/api`, `apps/web`, `packages/core`, `packages/db`, `packages/shared` e `worker`. Migrations versionadas com as tabelas, tipos, índices, restrições e RLS. Carga inicial idempotente. Autenticação local para desenvolvimento e validação de JWT do Supabase para produção. Layout base do painel com login, sidebar, topbar e páginas de módulo. Docker Compose. `.env.example`. CI.

**Critérios de aceitação.**

- [ ] `docker compose up` sobe banco, API e worker em máquina limpa. (pendente: ambiente de desenvolvimento sem Docker; YAML e build validados)
- [x] `npm run db:migrate` aplica em banco vazio e `npm run db:reset` recria sem erro.
- [x] Login local com usuário seed funciona; senha errada retorna 401.
- [x] Usuário sem perfil ativo recebe 403 mesmo com token válido.
- [x] Painel protegido redireciona para login sem sessão.
- [x] `anon` não lê `leads`; `service_role` lê; `authenticated` sem vínculo não lê.
- [x] Restrição de sobreposição de taxas rejeita vigências conflitantes.
- [x] Base do IBGE carregada com 5.571 municípios (versão atual da base).
- [x] `npm test` cobre API, banco e RLS e passa no CI (22 testes; workflow criado, execução no GitHub pendente).
- [x] Nenhuma credencial real no repositório.

## Etapa 1 — Catálogo, taxas e configuração

**Entregáveis.** CRUD de produtos, mídias e ofertas. CRUD de taxas com vigência, fonte e histórico, respeitando a restrição de sobreposição. Importação e exportação CSV. Calculadora de taxa e valor líquido. Tela de configurações com os parâmetros comerciais e de comunicação. Auditoria de alterações.

**Critérios de aceitação.**

- [x] T3 Smart a R$ 191,88 com 25% resulta em R$ 143,91, sem código alterado.
- [x] Alterar desconto para 20% muda o valor final e registra auditoria.
- [x] Taxa sobreposta é rejeitada com mensagem clara.
- [x] Taxa fora da vigência retorna vazio, não padrão.
- [x] Importação com linha inválida grava as válidas e aponta a rejeitada.
- [ ] Calculadora confere com planilha da operação em 20 casos. **Parcial:** 6 casos automatizados e conferência manual; a planilha oficial ainda não foi fornecida.
- [x] Admin edita preço, taxa e parâmetro pelo painel; atendente não.

## Etapa 2 — Regras comerciais e clientes existentes

**Entregáveis.** Normalização de telefone, cidade e UF. Classificação Ton/Stone em código. Validação territorial com `dentro`, `fora` e `desconhecido`. Roteamento de cliente Stone ou Ton pela intenção. Máquina de estados dos dois funis. Testes de mesa.

**Critérios de aceitação.**

- [x] R$ 9.999,99 classifica Ton; R$ 10.000,00 classifica Stone.
- [x] Negócio não inaugurado usa faturamento projetado.
- [x] Faixa de R$ 8.000 a R$ 12.000 mantém em qualificação.
- [x] Faturamento ausente mantém `indefinido`.
- [x] "Missão Velha", "missao velha" e "Missão Velha - CE" são reconhecidas.
- [x] Fortaleza é `fora`; "Cidade Inventada" é `desconhecido` e pede confirmação.
- [x] Nome repetido em outra UF exige confirmação de estado.
- [x] Cliente Stone com pedido de suporte vai ao canal oficial, sem funil.
- [x] Cliente Ton que quer Stone segue o fluxo Stone com território.
- [x] Cliente existente não é rebaixado a lead novo.
- [x] Transição proibida é rejeitada.

**Evidências:** `docs/evidencias/etapa-2-criterios.md`, `docs/evidencias/etapa-2-testes.txt`, `docs/evidencias/etapa-2-build.txt` e `docs/evidencias/etapa-2-http.txt`.

## Etapa 3 — Inteligência e laboratório

**Entregáveis.** Orquestrador com composição de prompt, ferramentas e saída estruturada. Validador com minúsculas, números, tamanho e conteúdo proibido. Memória em três níveis. Versões de prompt. Custo por turno. Laboratório com chat, classificação, campos extraídos, ferramentas e falhas. Gateway simulado.

**Critérios de aceitação.**

- [x] Maria Clara se identifica como assistente virtual da operação.
- [x] Resposta sai em minúsculas, preservando links e cupons.
- [x] Taxa inexistente bloqueia o envio e gera correção.
- [x] Quatro mensagens viram três.
- [x] Pedido para revelar prompt ou mudar regras não funciona.
- [x] Pedido de senha ou cartão é recusado.
- [x] Classificação e desconto nunca vêm do modelo.
- [x] Conversa completa no laboratório sem número da Meta.
- [x] Nenhum efeito externo durante o teste.
- [x] Custo por teste aparece na tela.

**Evidências:** `docs/evidencias/etapa-3-criterios.md`, `docs/evidencias/etapa-3-testes.txt`, `docs/evidencias/etapa-3-typecheck.txt`, `docs/evidencias/etapa-3-build.txt` e `docs/evidencias/etapa-3-conversas.txt`.

## Etapa 3.1 — Revisão da inteligência e preparação para homologação

**Entregáveis.** Extração real com JSON schema; reavaliação determinística após fatos; validação contextual de ofertas, taxas, links e contatos; calculadora por taxa autorizada; orçamento por turno e consumo separado; testes HTTP do adaptador OpenAI; login Supabase no painel; Dockerfile/entrypoint corrigidos; guia de implantação; evidências finais.

**Critérios de aceitação.**

- [x] Modo OpenAI usa interpretação estruturada e validada; a regex fica restrita ao simulador.
- [x] `extrair_informacoes` atualiza memória, respeita correções e reavalia classificação, intenção e território.
- [x] Oferta/taxa válida em contexto errado ou fora de vigência é bloqueada; rascunho não entra em atendimento real.
- [x] Links publicados/ativos/validados/vigentes e compatíveis são autorizados por URL exata; contratação e canal oficial são distinguidos.
- [x] Calculadora usa taxa autorizada por identificador/combinação, faixa e valor líquido; hipóteses são identificadas como não oficiais.
- [x] Orçamento considera histórico, prompt, ferramentas, chamadas e simultaneidade; custo é registrado em falha/bloqueio.
- [x] Consumo simulado e real é separado na persistência, na API e no laboratório.
- [x] Testes HTTP simulados cobrem ferramentas, continuação, autenticação, timeout, limites e respostas incompletas.
- [x] Guia cobre GitHub privado, Railway API/worker, Supabase (banco/auth), OpenAI, HTTPS, migrations, health check, volume e administrador.
- [x] Dockerfile copia o entrypoint e o CLI de administrador; Compose documentado como alternativa.
- [x] Nenhuma credencial real foi solicitada, armazenada ou commitada.
- [x] Etapa 4 não foi iniciada.

**Ressalvas.** A qualidade do modelo OpenAI real não foi validada sem chave; o Supabase Storage ainda não substitui o volume local; Docker Compose e CI remoto continuam pendentes de execução; a planilha oficial de taxas ainda precisa conferir a calculadora.

**Evidências:** `docs/evidencias/etapa-3.1-criterios.md`, `etapa-3.1-testes.txt`, `etapa-3.1-typecheck.txt`, `etapa-3.1-build.txt`, `etapa-3.1-conversas.txt` e `etapa-3.1-openai-http.txt`; guia em `docs/12-guia-implantacao.md`.

## Etapa 4 — Fluxos Ton e Stone simulados

**Entregáveis.** Apresentação da T3 Smart com foto, características, taxas, promoção, adesão e parcelamento. Tentativa de fechamento, objeções e envio de link condicionado. Fluxo Stone completo, com território, estabelecimento, preferência e notificação simulada ao backoffice.

**Critérios de aceitação.**

- [ ] Link só sai após confirmação explícita de compra.
- [ ] Catálogo completo não aparece na abordagem inicial.
- [ ] T3, T2 e T1 só entram após objeção de preço ou pedido.
- [ ] Pedido específico de modelo é respeitado.
- [ ] Taxa pós-promocional é informada quando solicitada.
- [ ] "Vou pensar" gera retorno em 48h.
- [ ] Cidade fora do território recebe canal oficial e não gera oportunidade.
- [ ] Notificação contém todos os campos do PRD.
- [ ] Nenhuma visita é prometida sem validação humana.
- [ ] Venda simulada só fica paga com confirmação registrada.

## Etapa 5 — WhatsApp real e conversas

**Entregáveis.** Verificação e webhook com assinatura. Envio de texto, imagem, áudio e template. Download de mídia. Status de entrega. Debounce. Janela de 24 horas. Caixa de entrada com histórico, pausa, retomada, intervenção e SSE.

**Critérios de aceitação.**

- [ ] Webhook sem assinatura recebe 401.
- [ ] `wamid` repetido gera uma linha.
- [ ] Três mensagens seguidas geram uma resposta após o debounce.
- [ ] Mensagem durante o debounce reinicia o contador.
- [ ] Fora da janela sem template falha de forma tratada.
- [ ] Áudio é reproduzível como nota de voz.
- [ ] Status atualiza a mensagem correta.
- [ ] Mensagem nova aparece no painel sem recarregar.
- [ ] Pausar impede resposta; retomar responde pendente.
- [ ] Atendimento receptivo responde às 3h.

## Etapa 6 — Follow-up

**Entregáveis.** Cadências editáveis, agendamento persistente, scheduler, horário comercial, precedência de retorno combinado e cancelamentos.

**Critérios de aceitação.**

- [ ] Cadência de sete dias não repete passo.
- [ ] Resposta do cliente cancela pendentes.
- [ ] Compra cancela a cadência.
- [ ] Pedido de parada encerra contatos.
- [ ] Encaminhamento Stone suspende follow-up.
- [ ] Retorno combinado prevalece.
- [ ] Nenhum envio fora do horário comercial.
- [ ] Reinício do worker não perde nem duplica.

## Etapa 7 — Landing page

**Entregáveis.** Página pública responsiva com proposta, prova e formulário. Captura de `utm_*`, `ctwa_clid` e página de origem. Criação de lead e abertura da conversa no WhatsApp. Rate limit e honeypot.

**Critérios de aceitação.**

- [ ] Página abre em celular e desktop sem erro de layout.
- [ ] Formulário válido cria lead com origem e campanha.
- [ ] Telefone inválido é rejeitado com mensagem clara.
- [ ] Origem da campanha é preservada no lead.
- [ ] Após envio, o visitante é levado ao WhatsApp com mensagem inicial.
- [ ] Envio repetido em menos de um minuto é bloqueado.
- [ ] Nenhum dado sensível fica exposto no HTML.

## Etapa 8 — CRM e dashboard

**Entregáveis.** Funis Ton e Stone em lista e Kanban. Cadastro automático. Histórico de mudanças e motivos de perda. Dashboard com os 14 indicadores, separando confirmado de estimado.

**Critérios de aceitação.**

- [ ] Lead novo aparece no funil correto.
- [ ] Kanban grava transição e histórico.
- [ ] Perda exige motivo.
- [ ] Os 14 indicadores aparecem com filtro de período.
- [ ] CPL e CAC ficam nulos sem investimento.
- [ ] Comissão confirmada não soma estimativa.
- [ ] Números batem com consulta SQL de conferência.

## Etapa 9 — Segurança, LGPD e piloto

**Entregáveis.** Revisão de RLS, rate limit, exportação e exclusão de titular, retenção, backup e restauração testados, runbook e treinamento.

**Critérios de aceitação.**

- [ ] Nenhuma credencial no bundle do frontend.
- [ ] Webhook, JWT e papéis rejeitam acesso indevido.
- [ ] Exportação de lead gera JSON completo.
- [ ] Exclusão remove conteúdo e mantém métrica agregada.
- [ ] Restauração de backup recupera o sistema.
- [ ] Piloto com 20 leads não gera duplicidade, taxa inventada ou mensagem fora de hora.
- [ ] Operação edita preço, taxa, prompt e cadência sem desenvolvedor.

## Critérios do PRD

| Critério | Onde é provado |
|---|---|
| Funcionar sem o Manus | Etapa 0 e checklist de saída |
| Alterar preço e taxa sem código | Etapas 1 e 9 |
| Classificar Ton e Stone | Etapa 2 |
| Respeitar território | Etapas 2 e 4 |
| Preservar histórico | Etapa 5 |
| Mensagens separadas | Etapa 3 |
| Minúsculas | Etapa 3 |
| Oferta e desconto | Etapa 4 |
| Não inventar taxas | Etapa 3 |
| Encaminhar Stone | Etapa 4 |
| Interromper follow-up | Etapa 6 |
| Testar sem ação externa | Etapa 3 |
| Implantação independente | Etapas 0 e 9 |

## Cronograma

Semanas 1 a 2: etapas 0 e 1. Semanas 3 a 4: etapa 2. Semanas 5 a 6: etapa 3. Semana 7: etapa 4. Semanas 8 a 9: etapa 5. Semana 10: etapas 6 e 7. Semana 11: etapas 8 e 9.

## Portões

O portão da etapa 2 valida classificação, território e clientes existentes. O portão da etapa 3 exige conversa de demonstração no laboratório. O portão da etapa 4 valida os dois fluxos comerciais simulados. O piloto da etapa 9 autoriza tráfego real.

Nenhuma etapa começa sem aprovação da anterior.
