# Etapa 3.7 — correção dos bloqueios da inteligência comercial

Base: 3.6.0 (commit `1a10624`, tag `v3.6.0-fix.1`). Nenhuma publicação de prompt, nenhuma chamada real de WhatsApp e nenhuma homologação extensa com API real.

## 1. Escala do auditor

**Causa raiz.** O prompt do auditor enviava a rubrica completa, inclusive `peso` (1,0–1,2), sem declarar a escala; o JSON Schema não tinha `minimum`/`maximum`; o parser aceitava qualquer nota até 10 e descartava silenciosamente as inválidas. O modelo devolveu pesos como notas (0,97; 1,08; 1,2), e a aprovação que exige 8/10 reprovou os 30 cenários, apesar de 27 recomendações de aprovação.

**Correção.** A rubrica chega ao auditor sem pesos. A escala 0–10 é explícita no prompt e no schema, o laudo declara `escala` (`0-10` ou `0-1`) e uma nota fora do limite invalida o laudo inteiro para retentativa. Laudo 0–1 com recomendação de aprovação é normalizado para 0–10 e registrado em `escalaAplicada`; o mínimo 8, a recomendação do auditor e a ausência de falha crítica continuam obrigatórios.

**Efeito esperado sobre o JSON anexado.** Os 19 cenários sem falha determinística e com recomendação de aprovação passam a ser computados com notas 9,4–10. Os 8 cenários com falha crítica determinística e os 3 com auditoria reprovada continuam reprovados. A bateria completa continua reprovada porque 19/30 = 63% < 90%; nenhum critério foi flexibilizado.

## 2. Bloqueio indevido de respostas

**Causa raiz.** `validarSaidaIA` tratava a palavra "desconto" em "não consigo confirmar desconto" como oferta quando `podeApresentarOferta=false`; a resposta era rejeitada, a retentativa repetia a mesma recusa e o sistema substituía tudo pelo fallback fixo "posso te explicar as soluções e características...". O fallback se repetia nos turnos seguintes.

**Correção.** O bloqueio comercial só dispara com valor (`R$`/`%`) ou menção afirmativa a desconto, cupom, promoção ou condição especial; negação imediatamente anterior ao termo é reconhecida como recusa. A orientação de correção e as restrições V3 passam a dizer explicitamente que informações gerais, respostas diretas e perguntas de qualificação continuam permitidas, e que a recusa deve ser natural e não repetida.

## 3. Validações determinísticas de telefone, preço e parcelamento

**Causa raiz.** O verificador só reconhecia telefones e valores retornados por ferramenta na própria conversa. O 0800 ativo/validado no cadastro e as condições vigentes do catálogo não entravam; por isso o telefone era reprovado em sete cenários. Valores de parcela calculados a partir do valor final autorizado (ex.: 143,91 / 12 = 11,99) também não eram reconhecidos.

**Correção.** `verificarCenario` recebe `FontesAutorizadas`: canais oficiais ativos/validados e condições vigentes do catálogo canônico, com valor de tabela, desconto, valor final, parcelas e valores de cada parcela. A verificação continua reprovando qualquer valor ou telefone sem fonte. O 0800 só passa se estiver ativo e validado em **Maria Clara → Canais oficiais**.

## 4. Consistência do cliente simulado

**Causa raiz.** O prompt do cliente não declarava o perfil do cenário nem proibia inventar volume; em `ton-preco-01` o cenário informa R$ 25.000 e o cliente disse "giro cerca de 15 mil". O limite `classificacao.limite_stone` está em R$ 10.000 no seed, enquanto os cenários Ton usam R$ 25.000–94.000; por isso os nove cenários Ton de preço/taxa/fechamento terminam classificados Stone mesmo com o faturamento correto.

**Correção.** O prompt declara o perfil e exige os valores exatos dos FATOS. Uma guarda determinística detecta faturamento divergente (inclusive "15 mil" e "25.000"), tenta uma correção e usa a fala correta se a retentativa falhar. O limite Stone não foi alterado: é decisão comercial. Ajuste necessário no painel **Configurações → Classificação comercial**: elevar `classificacao.limite_stone` acima do maior faturamento Ton (R$ 94.000), por exemplo R$ 100.000, se essa for a regra da operação.

## Testes

- `tests/homologacao-3.7.test.ts`: 9/9 (escala 0–10, normalização 0–1, limite inválido, aprovação, telefone com/sem fonte, valores/parcelas autorizados, cliente inventando faturamento, recusa de desconto e cupom).
- Regressões direcionadas: `v35` 11/11, `homologacao-determinismo` 3/3, `v36-regressao` 16/16, `v3-regressao-341` e `validacao-links-342` 26/26.
- `npm run typecheck`: aprovado (api + web).
- `npm run build`: aprovado (web, api, worker).

## Publicação

1. Backup do banco.
2. Aplicar o ZIP sobre a cópia de trabalho preservando `.env` e `storage/`.
3. `npm ci && npm run build`.
4. Reiniciar API e worker (ou `docker compose up -d --build`).
5. Reabrir a homologação anterior; a execução continua no servidor e os resultados são preservados.
6. Ajustar o limite Stone no painel e, se necessário, ativar/validar o 0800.
