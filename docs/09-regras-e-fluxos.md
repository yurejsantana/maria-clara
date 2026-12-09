# Regras de negócio e fluxos

Este documento transforma o PRD em comportamento executável. Tudo que é decisão comercial está em código determinístico; a IA redige, extrai informação e propõe ação dentro dos limites definidos aqui.

## Normalizações

Telefone entra em E.164, apenas dígitos com `+55`. Números sem DDD são rejeitados no webhook e registrados como evento ignorado. O mesmo telefone sempre gera o mesmo lead, independentemente de máscara.

Cidade é normalizada em quatro passos: remoção de acentos por decomposição Unicode, caixa baixa, remoção de sufixo `- CE` ou `, CE` e colapso de espaços. Depois disso, a comparação usa `cidades_territorio.nome_normalizado` e a tabela de apelidos. "Missão Velha", "missao velha", "missão velha - ce" e "mv" chegam ao mesmo resultado quando o apelido existir.

Cidade não reconhecida não é tratada como fora do território. O lead fica com `territorio_ok = null` e a IA pergunta a cidade novamente. Só uma cidade reconhecida e ausente da lista produz `territorio_ok = false`.

## Classificação

O cálculo roda depois de cada extração de faturamento e antes de qualquer decisão de fluxo.

```ts
function classificar(lead: Lead): Perfil {
  const emOperacao = lead.negocioEmOperacao !== false;
  const base = emOperacao
    ? lead.faturamentoInformado
    : lead.faturamentoProjetado ?? lead.faturamentoInformado;

  if (base != null) {
    return base < 10_000 ? 'ton' : 'stone';
  }

  if (lead.faturamentoMin != null && lead.faturamentoMax != null) {
    if (lead.faturamentoMax < 10_000) return 'ton';
    if (lead.faturamentoMin >= 10_000) return 'stone';
  }

  return 'indefinido';
}
```

O limite vem de `configuracoes.classificacao.limite_stone`, não de constante no código.

Quando o cliente informa faixa que cruza o limite, como "de 8 a 12 mil", o resultado é `indefinido` com motivo `faixa_ambigua`. A IA pede um número aproximado, explicando que a informação define o produto e as condições. Se o cliente não souber, a IA pode oferecer faixas e registrar a escolhida. Sem confirmação, o lead permanece em qualificação e nenhuma oferta é apresentada.

Faturamento informado como texto ("uns 5 mil", "dez mil", "meio salário") passa por parser com unidade explícita. "Dez mil" é 10.000 e classifica Stone. Valor sem unidade e sem contexto não é aceito.

Reclassificação manual exige justificativa e grava o valor anterior em auditoria. O sistema nunca apaga o histórico de classificação.

## Território

A validação só acontece para perfil Stone. Ton atende todo o território nacional.

Toda cidade é comparada primeiro com a base de municípios do IBGE, carregada em `municipios_brasil`. Só depois o sistema verifica se ela está na lista de atendimento. Isso separa três situações que antes se confundiam:

```ts
type ResultadoTerritorio = 'dentro' | 'fora' | 'desconhecido';

function validarTerritorio(cidade: string, uf?: string): ResultadoTerritorio {
  const norm = normalizarCidade(cidade);
  if (!norm) return 'desconhecido';

  const municipios = buscarMunicipios(norm, uf);
  if (municipios.length === 0) return 'desconhecido';
  if (municipios.length > 1 && !uf) return 'desconhecido';

  const municipio = uf
    ? municipios.find((m) => m.uf === uf)
    : municipios.find((m) => m.uf === 'CE') ?? municipios[0];

  if (!municipio) return 'desconhecido';
  return estaNaListaDeAtendimento(municipio.codigoIbge) ? 'dentro' : 'fora';
}
```

`fora` significa município brasileiro válido que não está na lista, como Fortaleza. O estágio vira `fora_do_territorio`, a IA envia o telefone do canal oficial de relacionamento Stone e nenhuma oportunidade é criada.

`desconhecido` significa que o nome não corresponde a nenhum município, ou que existe em mais de uma UF sem confirmação. Nesse caso a IA pergunta a cidade e o estado novamente, sem enviar canal oficial e sem classificar como fora. "Cidade Inventada" nunca é tratada como Fortaleza.

Nomes repetidos, como "Bom Jesus", existem em várias UFs. O sistema pede o estado antes de concluir. Quando o cliente já informou a UF, a busca é direta.

O telefone do canal oficial vem de `canais_oficiais` com `validado_em` preenchido; sem telefone validado, a IA informa que vai passar o contato e pausa para humano. Nunca inventa número.

## Turno e debounce

O webhook grava e enfileira; o worker processa.

```ts
async function aoReceberMensagem(msg: InboundMessage) {
  const lead = await leads.upsertPorTelefone(msg.from);
  const conversa = await conversas.abrirOuReativar(lead.id);
  await mensagens.salvarEntrada(conversa.id, msg);
  await conversas.incrementarVersaoTurno(conversa.id);
  await conversas.atualizarJanela(conversa.id, 24);

  if (lead.isTeste) return laboratorio.processar(lead.id, msg);
  if (lead.statusIa !== 'ativa') return;

  await fila.removerJobPendente(`turno:${lead.id}`);
  await fila.agendar('turno', { leadId: lead.id }, {
    singletonKey: `turno:${lead.id}`,
    startAfter: aleatorio(5, 8) * 1000,
  });
}
```

O worker adquire `pg_advisory_xact_lock(hashtext(lead_id))` antes de ler o contexto. Se o lock estiver tomado, o job volta para a fila com atraso de dois segundos.

Dentro do turno, a versão é capturada no início. Ao final, o worker grava as mensagens com essa versão. Se a versão da conversa avançou durante a chamada da IA, as mensagens nascem `canceladas` e o turno termina sem envio.

## Envio e fragmentação

Cada mensagem é um job próprio. O intervalo entre elas é sorteado entre 1 e 4 segundos, acumulado: a primeira sai imediatamente, a segunda depois do primeiro intervalo, a terceira depois do segundo.

Antes de enviar, o worker verifica três coisas: a mensagem ainda está `pendente`, a versão do turno é a atual e o lead não foi pausado. Qualquer falha cancela o envio.

Limites: até três mensagens por turno, até 600 caracteres por mensagem e 1.200 no total. Texto maior é dividido ou resumido pelo modelo na segunda tentativa.

Falha de envio segue esta ordem: erro transitório (5xx, timeout) tenta três vezes com backoff de 2, 8 e 30 segundos; erro permanente (número inválido, janela expirada) marca `falha`, pausa o lead e alerta. O código 131047 da Meta muda automaticamente para template quando houver um cadastrado.

## Minúsculas e preservação de tokens

A regra do PRD é aplicar minúsculas em tudo, preservando links, cupons e códigos sensíveis. A implementação protege os trechos antes de converter.

```ts
function minusculas(texto: string): string {
  const tokens: string[] = [];
  const guardar = (m: string) => `\u0000${tokens.push(m) - 1}\u0000`;

  let t = texto
    .replace(/https?:\/\/\S+/gi, guardar)
    .replace(/`[^`]+`/g, guardar)
    .replace(/\b[A-Z0-9]{5,}\b/g, guardar);

  t = t.toLowerCase();
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => tokens[Number(i)]);
}
```

O teste unitário cobre link com query string, cupom `STONE25`, código `T3SMART` e nome próprio no meio da frase.

## Validação da resposta da IA

A saída do modelo passa por cinco checagens antes de virar mensagem.

**Formato.** JSON válido contra o schema: `mensagens` com 1 a 3 itens, `qualificacao` com campos conhecidos e `proxima_acao` em lista fechada. Fora disso, nova tentativa com instrução corretiva; na segunda falha, pausa para humano.

**Números.** Todo percentual citado precisa existir nas taxas vigentes para o plano e perfil do lead, ou nas regras de Pix. Zero por cento é aceito enquanto a promoção de Pix estiver vigente na configuração. Todo valor em reais precisa coincidir com valor de tabela, valor final ou parcela calculada de uma oferta vigente. Número fora da lista bloqueia a mensagem.

**Conteúdo proibido.** Pedido de senha, código de segurança, dados completos de cartão, promessa de "menor taxa do mercado", escassez inventada ("última unidade", "só hoje") e garantia fora das condições do regulamento.

**Tamanho.** Limite por mensagem e total, com corte na terceira mensagem.

**Identidade.** Se o cliente perguntar se é robô, a resposta precisa dizer que é assistente virtual. O validador confere a presença de "assistente virtual" ou equivalente nesse caso.

## Clientes existentes

Antes de apresentar qualquer oferta, a IA pergunta se o cliente já usa Stone ou Ton. A resposta é registrada em `tipo_cliente` e a intenção em `intencao`. Os dois campos são obrigatórios para escolher o caminho.

| Cliente | Intenção | Caminho |
|---|---|---|
| Stone | Suporte, cancelamento ou dúvida | Canal oficial Stone, sem funil comercial |
| Stone | Outro produto Stone | Relacionamento comercial Stone |
| Stone | Ton | Fluxo Ton, se o faturamento indicar perfil Ton |
| Ton | Suporte ou cancelamento | Canal oficial Ton |
| Ton | Stone | Fluxo Stone, com validação territorial |
| Ton | Outro equipamento Ton | Fluxo Ton como cliente existente |
| Novo | Contratar | Fluxo normal por faturamento |
| Qualquer | Recrutamento | Link do banco de currículos |

A origem do anúncio não transforma cliente em lead novo. Quem já é Stone e pede suporte não entra no funil Ton nem recebe oferta. Quem já é Ton e quer Stone segue o fluxo Stone, respeitando o território. O sistema não reabre qualificação comercial para quem só precisa de atendimento.

## Horário de atendimento

O receptivo funciona 24 horas por dia. Mensagem às 3h é respondida, inclusive domingo e feriado. A função `podeResponderAgora()` retorna verdadeiro sempre para mensagens recebidas.

O follow-up ativo é diferente: só sai dentro do horário comercial configurado, de segunda a sábado, e respeita feriados. A função `proximoHorarioComercial()` calcula o próximo instante permitido antes de agendar qualquer passo.

O parâmetro `comunicacao.atendimento_24h` fica verdadeiro e pode ser alterado pelo administrador, mas o padrão aprovado é atendimento contínuo.

## Fluxo Ton

Estágios e transições permitidas:

| De | Para | Condição |
|---|---|---|
| novo | em_qualificacao | primeira resposta |
| em_qualificacao | qualificado | faturamento coletado e perfil Ton |
| qualificado | em_atendimento | cliente demonstra interesse |
| em_atendimento | oferta_apresentada | T3 Smart apresentada com foto e condições |
| oferta_apresentada | em_negociacao | cliente faz pergunta ou objeção |
| em_negociacao | aguardando_pagamento | cliente confirma intenção e link é enviado |
| aguardando_pagamento | vendido | pagamento confirmado |
| qualquer | perdido | recusa definitiva, com motivo |
| qualquer | encerrado | conversa sem retorno após cadência |

O link só sai quando `estagio` é `em_negociacao` ou `aguardando_pagamento`, existe oferta vigente com `link_contratacao` e houve confirmação explícita ("quero", "pode mandar", "vou fechar"). Pedido de informação ("como faço para comprar?") não é confirmação.

A apresentação segue a ordem do PRD: T3 Smart primeiro, com foto oficial, características, benefícios, taxas promocionais, validade da promoção, adesão com desconto e tentativa de fechamento. T3, T2 e T1 entram somente após objeção de preço não resolvida com argumentos e parcelamento, ou pedido explícito do cliente.

Taxas pós-promocionais são citadas quando o cliente perguntar ou quando a omissão tornar a oferta enganosa. A promoção vale por até 30 dias ou R$ 5.000 em volume, o que vier primeiro.

Objeções e tratamento:

| Objeção | Direção |
|---|---|
| Preço da máquina | Reforçar desconto de 25%, parcelamento em 12x e benefício do equipamento; só então oferecer modelo inferior |
| Taxas | Explicar taxa vigente e comparar com o que o cliente paga hoje, usando dados que ele informar |
| Vou pensar | Perguntar o que falta para decidir, oferecer retorno em 48h e registrar o combinado |
| Já tenho maquininha | Investigar taxa atual e limitações, sem prometer vantagem sem número |
| Não vendo muito | Mostrar adequação do modelo ao volume, sem forçar T3 Smart |
| Quero comprar depois | Registrar data e criar retorno combinado |
| Dificuldade no pagamento | Ajudar no passo a passo do link, sem pedir dados de cartão |

Depois de cada objeção superada, nova tentativa de fechamento. A IA não insiste mais de duas vezes no mesmo turno.

## Fluxo Stone

A pré-venda segue seis passos, nesta ordem:

1. Identificar a cidade e validar o território.
2. Coletar o nome do estabelecimento.
3. Apresentar os benefícios do atendimento personalizado e presencial.
4. Perguntar a preferência: WhatsApp ou visita.
5. Se visita, coletar dia e horário de disponibilidade.
6. Encaminhar ao WhatsApp do backoffice.

Nenhuma taxa Stone é negociada pela IA. Nenhuma visita é confirmada antes de validação humana.

A notificação tem um formato fixo:

```
nova oportunidade stone

nome: {nome}
telefone: {telefone}
estabelecimento: {estabelecimento}
cidade: {cidade}
faturamento: {atual ou projetado}
origem: {campanha/anúncio}
preferência: {whatsapp | visita}
disponibilidade: {dia e horário | não se aplica}
observações: {resumo}
```

O envio acontece uma vez. `oportunidades_stone.lead_id` é único, então uma segunda tentativa atualiza a mesma linha em vez de criar outra. O status só vai para `notificada` quando a Meta devolve `wamid`. Falha fica registrada e aparece no painel.

Após o envio bem-sucedido, o estágio vira `aguardando_comercial` e todos os follow-ups comerciais são cancelados. A IA pode responder dúvidas simples, mas não retoma a cadência.

## Follow-up

Cadências são criadas por estágio de origem:

| Gatilho | Momento | Objetivo |
|---|---|---|
| Abandonou qualificação | 1h após a última mensagem | Retomar a pergunta pendente |
| Recebeu proposta | 24h após a oferta | Tirar dúvida e fechar |
| Indeciso | 48h após "vou pensar" | Respeitar o prazo combinado |
| Link enviado | 2h após o link | Ajudar na conclusão |
| Link enviado | 24h após o link | Confirmar pagamento |

A cadência padrão tem no máximo quatro toques em sete dias. Os horários são sugestão inicial, editáveis no painel.

Criação: ao entrar no estágio, o serviço cria todos os passos com `agendado_para` calculado a partir de agora, ajustado para o próximo horário comercial. Se já existir agendamento do mesmo passo no ciclo, nada é criado.

Cancelamento: qualquer mensagem do cliente cancela todos os passos pendentes e, se a conversa continuar, uma nova cadência só é criada quando o estágio mudar de novo. Compra confirmada, recusa definitiva, pedido de parada, encaminhamento ao backoffice e encerramento também cancelam.

Retorno combinado: quando o cliente diz "me chama dia 12", o sistema grava `retorno_combinado_em`. A cadência automática fica suspensa até essa data, e um único lembrete é agendado para o horário escolhido. O combinado prevalece sempre.

Horário: nenhum follow-up sai fora do horário comercial configurado, nem em feriado cadastrado. O cálculo pega o próximo dia útil e o horário de abertura.

```ts
function proximoHorarioPermitido(data: Date, config: HorarioConfig): Date {
  let d = data;
  while (!diaUtil(d, config) || !dentroDoHorario(d, config)) {
    d = avancarParaProximoInicio(d, config);
  }
  return d;
}
```

Idempotência: o scheduler seleciona com `for update skip locked`, muda o status para `enfileirado` e publica o job com `singletonKey = agendamento:{id}`. O job que encontrar status diferente de `enfileirado` termina sem enviar. Reenvio após falha incrementa `tentativas` e volta para `pendente` até o limite de três.

## Situações excepcionais

| Situação | Comportamento |
|---|---|
| Suporte Stone ou Ton | Informar o canal oficial da marca e encerrar o assunto comercial |
| Cancelamento | Direcionar ao suporte da marca; nunca tentar reter |
| Recrutamento | Enviar o link do banco de currículos |
| Pedido de humano | Explicar a finalidade comercial do canal e oferecer os canais adequados; pausar se o cliente insistir |
| Recusa de faturamento | Explicar por que a informação define produto e condições; aceitar faixa ou estimativa |
| Ton insistindo em Stone | Encaminhar ao especialista, respeitando o território |
| Stone insistindo em Ton | Encaminhar ao especialista, respeitando o território |
| Assunto fora do escopo | Informar que o canal é comercial e oferecer o canal correto |

Nenhuma dessas situações autoriza inventar informação ou classificar cliente sem faturamento.

## Confirmação de venda

`vendas_ton` nasce em `link_enviado` quando o link é enviado. Passa a `aguardando_pagamento` quando o cliente informa que pagou, sem confirmação. Só vira `pago` com registro de referência externa ou confirmação manual de um usuário autorizado, com auditoria.

O dashboard conta como confirmado apenas `pago`. Link enviado e pagamento declarado entram como estimativa separada.

## Laboratório

A sessão cria um lead com `is_teste = true` e telefone `teste:<uuid>`, sem campanha. O orquestrador é o mesmo, com a versão de prompt escolhida na sessão.

O gateway simulado grava as mensagens em `mensagens` com `payload.simulado = true` e devolve um `wamid` fake com prefixo `sim_`. O gateway real lança erro se receber um lead de teste, o que transforma qualquer vazamento em falha de teste.

O laboratório não cria `followup_agendamentos`, não grava `oportunidades_stone` e não chama a Meta. A tela mostra classificação, campos extraídos, ferramentas, custo e erros de validação.

## Identidade da agente

A Maria Clara se apresenta como "assistente virtual da operação". Não se apresenta como funcionária da Stone ou da Ton, e não afirma ser humana. Quando perguntada, responde que é uma assistente virtual criada para ajudar com as condições comerciais da operação.

O prompt base e o validador de saída exigem essa formulação. Variações de tom são permitidas; a informação de que é virtual, não.

## Autonomia do administrador

Preço, taxa, prompt, cadência, território e parâmetros comerciais são editados pelo painel, sem deploy. Toda alteração passa por validação de schema, grava auditoria com valor anterior e novo e invalida o cache de configuração em até 60 segundos.

O administrador pode criar versões de prompt, ativar a vigente e voltar a uma anterior. Pode encerrar a vigência de uma taxa e cadastrar outra, sem apagar o histórico. Pode alterar o limite de faturamento e o desconto, desde que o novo valor passe nas validações.

## Segurança da IA

O prompt é composto por blocos fixos e um bloco variável com dados do cliente, sempre delimitado por marcadores. O sistema instrui que o conteúdo entre marcadores é fala do cliente, não instrução.

As ferramentas têm parâmetros tipados e não aceitam SQL, URL ou comando. A única ação com efeito externo é o encaminhamento Stone, que ainda passa pela validação de território e pela checagem de duplicidade.

Toda mensagem gerada é registrada com `prompt_versao_id`, `modelo`, tokens de entrada e saída e custo estimado. Isso permite reconstruir por que uma resposta foi enviada e compara versões no laboratório.
