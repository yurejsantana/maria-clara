# Riscos técnicos

Os riscos abaixo estão ordenados por impacto na operação. Cada um tem mitigação prevista na arquitetura e um plano de contingência para quando a mitigação falhar.

## Riscos altos

### Bloqueio ou limitação do número no WhatsApp

A Meta pode reduzir o limite diário, restringir o envio ou banir o número por denúncias, baixa qualidade ou comportamento de spam. Um número novo com disparo em massa e follow-up agressivo é o cenário mais provável.

Mitigação: número dedicado, aquecimento gradual, apenas contatos que iniciaram conversa, limite de três mensagens por turno, follow-up máximo de sete dias com no máximo quatro toques, respeito à janela de 24 horas e templates aprovados. O painel exibe `quality_rating` e o limite diário devolvido pela Meta. O worker pausa o envio quando a qualidade cai para vermelho e alerta o gestor.

Contingência: número reserva já verificado, troca do `phone_number_id` por configuração e comunicação aos leads em andamento por template aprovado.

### Resposta com taxa, preço ou condição inventada

O modelo pode completar um percentual que não existe ou prometer um benefício fora do regulamento. Isso gera passivo comercial e reclamação.

Mitigação: a IA não calcula taxa nem desconto; consulta ferramenta. O validador pós-modelo extrai todo percentual e valor em reais da resposta e compara com as taxas vigentes, ofertas e parcelas permitidas. Número fora da lista bloqueia o envio, gera uma nova tentativa com instrução corretiva e, se persistir, encaminha para humano com resposta neutra. O mesmo vale para "menor taxa do mercado", escassez e garantia fora das condições.

Contingência: versão de prompt anterior reativada em um clique, com registro de qual versão gerou cada mensagem.

### Vazamento de instruções ou manipulação por prompt injection

Um cliente pode pedir para a agente "ignorar as regras", revelar o prompt ou executar outra função. Como não há ferramenta de navegação, shell ou SQL, o alcance é limitado à conversa.

Mitigação: mensagens do cliente entram delimitadas como dados; o sistema instrui a não seguir comandos embutidos; ferramentas têm lista fechada de parâmetros; a saída passa por validação. O prompt completo nunca é enviado ao cliente e a chave da OpenAI fica só no servidor.

Contingência: pausa automática da IA quando o classificador de risco detectar tentativa repetida, com aviso ao atendente.

### Duplicidade ou ordem errada de mensagens

Webhook reenviado, retentativa de job ou dois workers no mesmo lead podem gerar resposta dupla ou fora de ordem.

Mitigação: `wamid` único, hash de webhook único, job de turno com chave única por lead, lock consultivo no PostgreSQL durante o turno, sequência de envio por conversa e cancelamento das pendentes quando chega mensagem nova. O envio usa `Idempotency-Key` própria por mensagem.

Contingência: rotina de reconciliação que compara `mensagens` com o histórico da Meta e marca divergências.

## Riscos médios

### Janela de 24 horas e templates

Fora da janela, a Meta recusa texto livre. Follow-up de sete dias quase sempre cai fora da janela.

Mitigação: o sistema calcula `janela_expira_em` a cada entrada e escolhe texto ou template. Templates são cadastrados com nome, idioma e variáveis, e o envio falha de forma explícita se o template não existir.

Contingência: cadência com apenas um toque fora da janela e retomada quando o cliente responder.

### Classificação errada por faturamento ambíguo

"Vendo uns 8 a 12 mil" cruza o limite de R$ 10.000. Classificar pelo ponto médio seria inventar.

Mitigação: o backend guarda mínimo e máximo. Se a faixa cruza o limite, o lead fica em qualificação e a IA faz uma pergunta de esclarecimento. Se o cliente recusar, permanece sem classificação, com estimativa registrada e observação para o comercial.

Contingência: reclassificação manual com justificativa e auditoria.

### Cidade com grafia divergente

"Missão Velha", "missao velha", "Missão Velha - CE" e "MV" precisam cair no mesmo território.

Mitigação: normalização sem acentos, caixa baixa, remoção de sufixo de UF e tabela de apelidos por cidade. Cidade não reconhecida não é tratada como fora do território: a IA pede confirmação.

Contingência: inclusão de apelido no painel, sem deploy.

### Custo e latência da IA

Prompt grande, histórico longo e modelo caro elevam custo por conversa e tempo de resposta.

Mitigação: uma chamada por turno, janela de 20 mensagens, resumo rolante, limite de 1.200 tokens de saída, modelo configurável e alerta de gasto diário. O laboratório usa o mesmo modelo para medir custo real antes do piloto.

Contingência: troca para modelo mais econômico por configuração e redução do contexto.

### Dependência de um único provedor de IA

Indisponibilidade ou mudança de preço da OpenAI afeta o atendimento.

Mitigação: a camada `ia` expõe `gerarResposta()` e `transcrever()`. O provedor é uma implementação. A troca por outro provedor compatível com o mesmo contrato não mexe no restante do sistema.

Contingência: resposta de espera e pausa da IA, com fila preservada para reprocessamento.

### Perda de eventos do webhook

Se a API estiver fora do ar, a Meta reenvia por tempo limitado. Eventos antigos podem não chegar.

Mitigação: resposta rápida, retentativa da Meta, gravação do payload bruto e rotina de reconciliação diária que busca conversas sem resposta há mais de 30 minutos e alerta.

Contingência: reprocessamento manual a partir de `webhook_eventos`.

### Dados pessoais em logs

Log de payload completo pode expor telefone, nome e conteúdo de conversa.

Mitigação: logs estruturados mascaram telefone e nunca registram corpo de mensagem em nível `info`. `payload` fica no banco com acesso restrito. Retenção de 24 meses com anonimização.

Contingência: rotina de expurgo de logs e revisão de campos antes de cada release.

## Riscos operacionais

### Dependência do Supabase

Mesmo sendo open source, o uso de recursos específicos pode dificultar a saída.

Mitigação: o backend usa SQL padrão, JWT padrão e Storage compatível com S3. Nenhuma função proprietária é usada. A migração para PostgreSQL próprio com GoTrue e MinIO está documentada.

### n8n fora do ar

Integrações acessórias param.

Mitigação: nenhum fluxo crítico passa pelo n8n. Investimento de tráfego pode ser lançado manualmente pelo painel; resumo diário é opcional.

### Erro humano na confirmação de venda

Marcar `pago` sem pagamento real distorce comissão e CAC.

Mitigação: confirmação exige referência externa ou observação, gera auditoria e pode ser desfeita por admin. O dashboard separa confirmado de estimado.

### Falta de manutenção após a entrega

A operação pode ficar sem desenvolvedor para ajustes.

Mitigação: documentação de operação, migrations, testes, workflows exportáveis e painel para as mudanças do dia a dia (preço, taxa, prompt, cadência). Alterações de código ficam restritas a novas funcionalidades.

## Matriz resumida

| Risco | Probabilidade | Impacto | Etapa que mitiga |
|---|---|---|---|
| Bloqueio do número | Média | Alto | 3 e 9 |
| Taxa inventada | Média | Alto | 4 |
| Prompt injection | Média | Alto | 4 |
| Mensagem duplicada | Média | Alto | 3 e 4 |
| Janela de 24h | Alta | Médio | 3 e 9 |
| Faturamento ambíguo | Alta | Médio | 2 |
| Cidade divergente | Média | Médio | 2 |
| Custo de IA | Média | Médio | 4 e 11 |
| Queda de provedor | Baixa | Médio | 4 |
| Perda de webhook | Baixa | Alto | 3 e 11 |
| Dados em log | Média | Médio | 11 |
| Dependência Supabase | Baixa | Médio | 0 e 11 |
| n8n indisponível | Média | Baixo | 8 |
| Venda confirmada errada | Média | Médio | 7 e 11 |
