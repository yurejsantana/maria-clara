# Informações pendentes

O que está listado aqui não pode ser deduzido do PRD nem inventado. Cada item indica o que trava e em que momento precisa chegar. Itens marcados como críticos impedem o piloto, não o início do desenvolvimento.

## WhatsApp e Meta

| # | Informação | Para que serve | Precisa antes de | Situação |
|---|---|---|---|---|
| 1 | Número dedicado e verificado no WhatsApp Business | Canal de atendimento | Etapa 3 (teste) e piloto | Pendente |
| 2 | App na Meta Business, com `app_id`, `app_secret`, `verify_token` | Webhook e envio | Etapa 3 | Pendente |
| 3 | Token permanente de usuário de sistema e `phone_number_id` | Envio de mensagens | Etapa 3 | Pendente |
| 4 | Modelos de template aprovados para follow-up e avisos | Comunicação fora da janela de 24h | Etapa 9 | Pendente |
| 5 | Horário de atendimento da IA | Comportamento fora do expediente | — | Resolvido: receptivo 24h, follow-up comercial |

O app da Meta precisa de revisão para os escopos `whatsapp_business_messaging` e `whatsapp_business_management`. A aprovação pode levar dias, então o pedido deve começar antes da etapa 3.

## Inteligência artificial

| # | Informação | Para que serve | Precisa antes de | Situação |
|---|---|---|---|---|
| 6 | Chave da OpenAI e organização | Chamadas da Responses API | Etapa 4 | Pendente |
| 7 | Modelo inicial e teto de gasto mensal | Custo e latência | Etapa 4 | Pendente |
| 8 | Responsável por aprovar versões de prompt | Governança da inteligência | Etapa 4 | Pendente |
| 9 | Posição sobre uso de áudio nas respostas | Custo de TTS e experiência | Etapa 9 | Pendente |

A revisão 3.4.2 está concluída tecnicamente no modo simulado. Falta repetir a conversa obrigatória com o GPT-4.1 Mini real no Railway, usando um link de checkout real da Ton com os parâmetros completos, e avaliar naturalidade, objeções e avanço para fechamento. Se o link real tiver parâmetros voláteis por sessão, a operação precisará definir uma política de parâmetros permitidos antes da homologação. Essa validação é de qualidade e segurança do link, não uma informação comercial a preencher.

## Comercial Ton

| # | Informação | Para que serve | Precisa antes de | Situação |
|---|---|---|---|---|
| 10 | Link de contratação por equipamento e cupom | Fechamento da venda | Etapa 7 | Pendente |
| 11 | Fotos oficiais da T3 Smart, T3, T2 e T1 | Envio na conversa | Etapa 7 | Pendente |
| 12 | Condições reais de parcelamento no checkout | Validar "12x" antes de prometer | Etapa 7 | Pendente |
| 13 | Tabela completa de taxas pós-promocionais (Elo/Amex, prazos, faixas) e planilha de 20 casos da calculadora | Evitar invenção, conferir a calculadora e atender pedidos específicos | Publicação real das taxas e piloto | Pendente |
| 14 | Regulamento Ton Mega+ em PDF e regras transitórias dos R$ 5.000 | Promoção, reenquadramento e pós-promoção | Etapa 1 | Pendente |
| 15 | Comissionamento interno por equipamento | Dashboard de comissão | Etapa 10 | Pendente |
| 16 | Definição de "venda confirmada": webhook do checkout ou registro manual | Status da venda | Etapa 7 | Pendente |
| 17 | Descrições, características e benefícios de cada equipamento | Apresentação comercial | Etapa 7 | Pendente |

A tabela promocional do PRD traz débito 0,57%, crédito à vista 0,57% e crédito em 12x 7,97%, sem declarar o prazo de recebimento. A carga inicial usa "um dia útil" por ser a prioridade comercial declarada, mas a confirmação é obrigatória.

## Stone

| # | Informação | Para que serve | Precisa antes de | Situação |
|---|---|---|---|---|
| 18 | Telefone do WhatsApp central do backoffice | Encaminhamento de oportunidades | Etapa 8 | Pendente |
| 19 | Telefone do canal oficial de relacionamento Stone | Leads fora do território | Etapa 8 | Pendente |
| 20 | Número ou link do suporte e do cancelamento Stone | Situações excepcionais | Etapa 8 | Pendente |
| 21 | Número ou link do suporte e do cancelamento Ton | Situações excepcionais | Etapa 7 | Pendente |
| 22 | Link do banco de currículos | Recrutamento | Etapa 8 | Pendente |
| 23 | Critérios de qualificação Stone além do faturamento | Evitar oportunidade fraca | Etapa 8 | Pendente |
| 24 | Horário de funcionamento do backoffice | Promessa de retorno | Etapa 8 | Pendente |

## Infraestrutura e operação

| # | Informação | Para que serve | Precisa antes de | Situação |
|---|---|---|---|---|
| 25 | Domínio e acesso ao DNS | Painel e webhook | Etapa 3 | Pendente |
| 26 | Servidor ou conta em Render/Railway/Fly.io | Hospedagem | Etapa 0 | Pendente |
| 27 | Repositório privado no GitHub | Versionamento e CI | Etapa 0 | Pendente |
| 28 | Projeto Supabase de produção e de homologação | Banco, auth e storage | Etapa 0 | Pendente |
| 29 | Fonte do investimento em tráfego (planilha ou Meta Ads) | CPL e CAC | Etapa 10 | Pendente |
| 30 | Volume esperado de leads por dia | Dimensionamento e limites | Etapa 0 | Pendente |
| 31 | Feriados locais além dos nacionais | Cadência de follow-up | Etapa 9 | Pendente |

## Jurídico e privacidade

| # | Informação | Para que serve | Precisa antes de | Situação |
|---|---|---|---|---|
| 32 | Prazo de retenção de conversas e dados | Política de expurgo | Piloto | Pendente |
| 33 | Encarregado de dados (DPO) e canal de solicitações | LGPD | Piloto | Pendente |
| 34 | Autorização de uso das marcas Stone e Ton | Identidade visual e comunicação | Etapa 5 | Pendente |
| 36 | Conteúdo, fotos e textos legais da landing page | Página de aquisição | Etapa 7 | Pendente |
| 37 | Domínio e certificado da landing | Publicação | Etapa 7 | Pendente |
| 38 | Destino do formulário: WhatsApp ou retorno por telefone | Conversão | Etapa 7 | Pendente |
| 35 | Texto de apresentação como assistente virtual da operação | Transparência | Etapa 3 | Definido; redação final editável |

## O que já está definido

Ficam fora desta lista e não precisam de nova confirmação: classificação em R$ 10.000, território das cinco cidades, desconto de 25% sobre adesão, prioridade T3 Smart, taxas promocionais Visa/Mastercard, regras de Pix, prazo de sete dias de follow-up, status dos funis, identidade e tom da agente, minúsculas na comunicação, atendimento receptivo 24h e roteamento de clientes existentes.

## Efeito no cronograma

A etapa 0 (fundação) e a etapa 1 (catálogo, taxas e configuração) estão concluídas com dados de exemplo e estruturas configuráveis. A pendência de taxas não impede o código da etapa 2, mas impede a publicação real das taxas e a conferência final da calculadora. A etapa 3 trava sem os itens 1 a 3. A etapa 7 trava sem os itens 10 a 12. A etapa 8 trava sem os itens 18 e 19. O piloto trava sem os itens 32 e 33.

A recomendação é abrir os pedidos 1, 2, 3 e 6 na primeira semana, porque são os que têm prazo externo.
