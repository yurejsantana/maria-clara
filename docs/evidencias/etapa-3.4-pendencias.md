# Pendências e limitações — Etapa 3.4

## Pendências comerciais

As decisões abaixo continuam sob responsabilidade da operação e não podem virar condição publicada sem confirmação: taxas oficiais por plano, bandeira e modalidade; percentuais promocionais e prazo de vigência; prazos de recebimento D+0/D+1; elegibilidade e regra do Pix Zero; bandeiras atendidas; condições da Ton pronta entrega; política de frete; links oficiais de contratação; canais de suporte; valores de produtos; parcelamento máximo por fluxo; e regra de visita Stone.

Nenhuma taxa, link, prazo, Pix ou benefício foi inventado para fechar a bateria. As fixtures usadas em teste são fictícias e não devem aparecer em atendimento real.

## Pendências de homologação

- Executar os cenários 17, 19, 20, 21 e 24 com LLM real ou fixture oficial.
- Comparar V2 e V3 com o mesmo modelo, mesmos cenários e avaliação humana; a 3.4 não mediu qualidade comercial real.
- Publicar o V3 somente após revisão e aceite explícito.
- Testar Docker Compose em máquina com Docker; neste ambiente só houve build fora de contêiner.
- Executar o CI no GitHub; o workflow existe, mas a execução remota não foi validada.
- Validar autenticação real pelo Supabase e o vínculo `auth_user_id` em novo deploy.
- Conferir a calculadora com a planilha oficial antes de usar qualquer taxa em produção.
- Validar worker, expiração de reserva, follow-up e logs em ambiente de homologação contínuo.
- Definir política de retenção de CPF hash, endereço e comprovante.
- Integrar WhatsApp real somente após aprovação; a 3.4 apenas enfileira mensagem candidata.
- Definir o provedor de pagamento e o processo manual/automático de conciliação.

## Limitações técnicas conhecidas

Não há envio de WhatsApp, processamento de pagamento, emissão fiscal, contrato digital, CRM completo, landing page ou integração Meta nesta etapa. O comprovante é armazenado como referência, não como prova de pagamento. A logística é um encaminhamento simulado, sem transportadora real. O estoque é local ao banco, sem reserva em marketplace ou ERP. A qualidade da conversa depende do modelo escolhido e não foi medida com LLM real.

O worker não substitui uma fila de produção: ele expira reservas e agenda follow-up no banco. Uma operação com múltiplas instâncias deve revisar concorrência, agendamento e observabilidade antes de escalar.

## Riscos residuais

O maior risco é tratar 165 testes verdes como aprovação comercial. Eles validam contratos, regras, persistência e bloqueios; não validam naturalidade, persuasão, empatia, negociação ou adequação ao tom da marca. O segundo risco é publicar condições provisórias por engano. O terceiro é operar follow-up sem revisar a grade de horário e a política de opt-out. Todos exigem aceite humano antes de atendimento real.
