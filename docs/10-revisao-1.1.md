# Revisão 1.1 — ajustes aprovados

A arquitetura D1 a D12 está aprovada. Esta revisão registra dez ajustes de escopo e comportamento, sem alterar a stack. O plano de implementação foi reordenado para validar a inteligência comercial antes de conectar o WhatsApp real.

## Ajustes

| # | Ajuste | Como fica |
|---|---|---|
| 1 | Prioridade na validação da inteligência | A IA e o laboratório passam para a etapa 3, antes do WhatsApp real |
| 2 | Laboratório antecipado | Conversas simuladas com a mesma IA de produção, sem número da Meta |
| 3 | Território com três estados | `dentro`, `fora` e `desconhecido`; cidade brasileira válida fora do território é diferente de cidade inexistente |
| 4 | Cliente existente | `tipo_cliente` e `intencao` direcionam o atendimento sem tratar todos como lead novo |
| 5 | Taxas sem sobreposição | Restrição de exclusão impede vigências conflitantes na mesma combinação |
| 6 | Landing page | Entra como etapa 7 do plano, com formulário e origem de campanha |
| 7 | Identidade | Maria Clara se apresenta como assistente virtual da operação |
| 8 | Atendimento 24h | Recepção responde a qualquer hora; follow-up ativo respeita horário comercial |
| 9 | Autonomia do administrador | Preço, taxa, prompt, cadência e parâmetros editáveis pelo painel, com auditoria |
| 10 | Independência do Manus | Nenhum componente usa serviço, token ou automação da plataforma em runtime |

## 1 e 2. Inteligência primeiro, laboratório antecipado

A etapa 3 passa a entregar o orquestrador e o laboratório juntos. A etapa 4 valida os fluxos Ton e Stone inteiramente simulados. O WhatsApp real entra na etapa 5, quando tom, classificação e limites já estiverem aprovados em laboratório.

O laboratório usa a mesma versão de prompt, o mesmo modelo e as mesmas ferramentas da produção. Muda apenas o gateway de mensagens: `Simulado` grava em `mensagens` com `payload.simulado = true` e devolve `wamid` com prefixo `sim_`.

## 3. Território com três estados

A validação anterior tratava cidade não encontrada como fora do território. Isso mandaria um cliente de cidade inexistente para o canal oficial e perderia o lead.

O modelo passa a ter uma base de municípios brasileiros, carregada do IBGE, e a lista de cidades atendidas aponta para ela. O resultado tem três valores:

- `dentro`: município brasileiro existe e está na lista de atendimento.
- `fora`: município brasileiro existe e não está na lista.
- `desconhecido`: não corresponde a nenhum município brasileiro, ou falta UF quando o nome é ambíguo.

Somente `fora` aciona o canal oficial Stone. `desconhecido` faz a IA pedir a cidade novamente. A base do IBGE tem 5.570 municípios e entra por carga separada, não por migration.

A normalização remove acentos, caixa e sufixo de UF. Nomes repetidos em mais de uma UF, como "Bom Jesus", exigem confirmação do estado.

## 4. Cliente existente

Dois campos novos em `leads`:

`tipo_cliente` indica `novo`, `cliente_stone`, `cliente_ton`, `cliente_ambos` ou `indefinido`.

`intencao` indica `contratar`, `suporte`, `cancelamento`, `duvida`, `recrutamento` ou `outro`.

O roteamento segue a intenção, não a origem do anúncio:

| Cliente | Intenção | Destino |
|---|---|---|
| Já é Stone | Suporte, cancelamento ou dúvida | Canal oficial Stone, sem funil comercial |
| Já é Stone | Quer outro produto Stone | Relacionamento comercial Stone |
| Já é Stone | Quer Ton | Fluxo Ton, se o faturamento indicar perfil Ton |
| Já é Ton | Suporte ou cancelamento | Canal oficial Ton |
| Já é Ton | Quer Stone | Fluxo Stone, com validação de território |
| Já é Ton | Quer outro equipamento Ton | Fluxo Ton como cliente existente, sem tratar como lead novo |
| Novo | Qualquer intenção comercial | Fluxo normal por faturamento |

A IA pergunta se o cliente já usa Stone ou Ton antes de apresentar oferta. A resposta é registrada em `tipo_cliente`. O sistema nunca rebaixa um cliente existente para "novo lead" só porque veio de anúncio.

## 5. Taxas sem sobreposição

A chave única anterior impedia duplicidade exata, mas permitia duas faixas de vigência sobrepostas para a mesma combinação. A calculadora poderia devolver duas taxas e escolher uma por acaso.

Entra uma restrição de exclusão com `btree_gist` sobre plano, bandeira, prazo, modalidade, parcelas, período, faixa e intervalo de datas. Duas linhas ativas que se sobreponham são rejeitadas pelo banco, com erro `23P01`.

Faixa nula é tratada como um valor fixo na restrição, para que a regra também valha para taxas sem faixa.

## 6. Landing page

A landing entra como etapa 7, depois de o atendimento estar validado. Terá página pública responsiva, formulário com nome e WhatsApp, captura de `utm_*` e `ctwa_clid`, gravação do lead e abertura da conversa no WhatsApp com mensagem inicial.

A landing não depende do Manus, do Supabase Auth nem de framework de marketing. É uma página estática servida pelo mesmo domínio, com um endpoint público protegido por rate limit e captcha opcional.

Conteúdo, fotos autorizadas, textos legais e domínio ficam pendentes de fornecimento.

## 7. Identidade

A Maria Clara se apresenta como "assistente virtual da operação", não como funcionária da Stone ou da Ton. A frase pode variar, mas precisa deixar claro que é virtual e que representa a operação comercial.

O prompt base e os testes de saída passam a exigir essa formulação. A IA não afirma ser humana em nenhuma hipótese.

## 8. Atendimento 24 horas

O atendimento receptivo funciona 24 horas por dia, todos os dias. Mensagem recebida às 3h é respondida.

O follow-up ativo continua restrito ao horário comercial configurado, de segunda a sábado, e respeita feriados. A distinção fica explícita em duas funções diferentes: `podeResponderAgora()` sempre verdadeiro para recepção; `proximoHorarioComercial()` para cadência.

O parâmetro `comunicacao.atendimento_24h` fica verdadeiro por padrão e editável.

## 9. Autonomia do administrador

O papel `admin` edita pelo painel, sem deploy e sem desenvolvedor:

- preço de tabela, desconto e parcelamento;
- taxas por bandeira, prazo, modalidade e vigência;
- prompts e versões;
- cadências, passos e horários;
- parâmetros comerciais, território e canais.

Toda alteração exige validação, grava auditoria com valor anterior e novo, e invalida o cache de configuração. O papel `gestor` edita catálogo, taxas e prompts, mas não usuários nem credenciais. O `atendente` não altera preço nem taxa.

## 10. Independência do Manus

Nenhum componente em runtime importa SDK do Manus, usa token da plataforma, depende de autenticação da Manus ou chama automação hospedada nela. O desenvolvimento usa a plataforma; a execução usa Docker, PostgreSQL, OpenAI e Meta diretamente.

O checklist de saída em `07-operacao-sem-manus.md` continua válido e será executado antes da entrega final.

## Efeito no plano

O plano passa de 12 para 10 etapas, com a inteligência na etapa 3. O total estimado cai para 53 dias, porque laboratório e fluxo simulado substituem parte do retrabalho com WhatsApp real.

| Etapa | Entrega | Dias |
|---|---|---:|
| 0 | Fundação | 4 |
| 1 | Catálogo, taxas e configuração | 5 |
| 2 | Regras comerciais e clientes existentes | 5 |
| 3 | Inteligência e laboratório | 8 |
| 4 | Fluxos Ton e Stone simulados | 6 |
| 5 | WhatsApp real e conversas | 7 |
| 6 | Follow-up | 5 |
| 7 | Landing page | 3 |
| 8 | CRM e dashboard | 5 |
| 9 | Segurança, LGPD e piloto | 5 |

## Pendências que continuam

Seguem sem confirmação: prazo da tabela promocional, condições do parcelamento em 12x, telefones oficiais, links, fotos, regulamento, comissões, retenção LGPD, DPO e conteúdo da landing. Nenhuma delas recebe valor definitivo em produção; ficam nulas, inativas ou marcadas como pendentes.
