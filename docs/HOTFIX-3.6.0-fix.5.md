# Maria Clara 3.6.0-fix.5

Base: ZIP oficial 3.6.0-fix.4 (todos os 323 arquivos conferidos byte a byte).
Referência: homologação rápida 8d0623a1-503b-42b4-a98c-4f24ef56c9d4, 7/10 aprovados, 3 reprovados, sem erro de infraestrutura.

## Correções

- **Link de venda Ton:** quando fluxo convencional, perfil Ton, permissão comercial, intenção/pedido atual, modelo e meio de pagamento estão confirmados, consulta o catálogo pela ferramenta existente e entrega a URL completa no backend. A resposta usa a revisão publicada, não parâmetros reescritos pela IA. Sem meio de pagamento, pergunta; se não houver link confirmado, não inventa. O limitador preserva URLs, e o validador continua bloqueando endereços não autorizados ou adulterados.
- **Taxas Ton:** território Stone não se aplica a Ton convencional; pronta entrega local e Stone continuam com suas exigências. Quando houver solicitação de taxa e oferta autorizada, o backend consulta as modalidades solicitadas e bandeiras padrão (ou explícitas). Renderiza taxas de débito/crédito à vista/Pix verificadas com modalidade, plano, bandeira, período e prazo; se não for possível montar uma resposta determinística válida, o modelo usa as consultas já feitas. Não inventa condições, duração promocional nem valores.
- **Homologação:** URLs exatas de retornos bem-sucedidos de ferramentas autorizadas não contaminam detecção de telefone/cartão; URLs cortadas ou alteradas continuam reprovadas. Verifica evidência de débito **e** crédito quando o cenário pede ambas. Proteção de contatos e dados fora da URL preservada.
- **Negociação e custo:** o modelo explicitamente escolhido é mantido em perguntas de pagamento/parcelamento, sem reiniciar a Smart. A resposta determinística evita chamada adicional da IA quando a entrega ou consulta são verificadas; não altera o orçamento existente. Histórico para o prompt substitui URLs por indicação de que já foram informadas, preservando a mensagem integral registrada.
- Sem migração, mudança de catálogo, configuração, credenciais, taxas, descontos, limites ou território comercial. O status de versão 3.6.0-fix.5 é registrado pela homologação.

## Validação e limitações

Suíte completa: 246 testes aprovados, zero falhas (240 anteriores + 5 novos testes unitários + 1 novo teste de integração; caso de integração de URL estendido). Typecheck e build executados. Suíte local com PostgreSQL isolado e provedor simulado/mock, incluindo integração com catálogo real do banco de testes. Casos novos verificam link de 9.500 caracteres persistido integralmente, sem chamada de redação, e consulta/renderização de débito e crédito de um cliente Ton fora do território Stone. Testes também cobrem adulteração, intenção, segurança e continuidade de modelo. Não houve compra, envio externo, chamadas reais à OpenAI, push ou deploy.

As heurísticas de intenção e de seleção de taxas não cobrem todas as expressões em linguagem natural. A renderização determinística não garante a conversão comercial; confirmar no Laboratório e homologação com catálogo da operação. O limite de comprimento do canal WhatsApp real ainda precisa ser validado; se necessário, cadastrar URL oficial mais curta, sem cortar parâmetros nem usar encurtador não autorizado. A duração/regulamento promocional precisa estar disponível nas fontes da instalação para ser comunicada integralmente.

## GitHub e Railway

1. Confirmar main = merge 985e3b6 da fix.4 e árvore sem divergência.
2. Criar branch hotfix/3.6.0-fix.5 a partir de main.
3. Executar git apply --check no patch e depois git apply.
4. Conferir alterações, npm ci, npm run typecheck, npm test (TEST_DATABASE_URL isolado), npm run build.
5. Push apenas da branch e abertura do PR, validar CI.
6. NÃO executar merge sem autorização de publicação: Railway tem auto deploy via main. Verificar também o worker, backup e rollback antes da autorização.
7. Após publicação autorizada, verificar logs e versão registrada, Central de Prontidão e rodar homologação personalizada de ton-link-01, ton-preco-01 e ton-taxa-01. Só depois rodar a rápida completa e decidir sobre liberação real.
