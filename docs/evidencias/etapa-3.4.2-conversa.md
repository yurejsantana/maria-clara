# Evidência 3.4.2 — link Ton complexo e confirmação afirmativa

Fixture de teste: T3 Smart, tabela R$ 194,88, desconto 25%, final R$ 146,16, até 12x.
O link contém parâmetros de rastreamento, 19 dígitos e uma URL codificada. Nenhum valor é oficial da operação.

## Cliente

Oi, quero uma máquina.

## Maria Clara

oi! eu sou a maria clara, assistente virtual da operação. você está pensando em ton, stone ou os dois?

## Cliente

Tenho uma padaria no Crato.

## Maria Clara

entendi. para eu indicar a melhor solução, qual faturamento você espera faturar por mês?

## Cliente

Vendo uns 5 mil por mês no cartão.

## Maria Clara

entendi, você já vende no cartão. para esse volume, a t3 smart é a recomendação da ton. quer que eu te passe o valor e as formas de pagamento?

## Cliente

Quero sim.

## Maria Clara

a t3 smart está com tabela de r$ 194,88. com 25% de desconto, o valor final fica r$ 146,16, em até 12x. o link oficial é https://ton.com.br/checkout/cart?userLag=tonmega_tier&userAnticipation=0&fbp=fb.1.1700000000000.1234567890123456789&utm_source=parceiro&utm_campaign=342&redirect=https%3A%2F%2Fton.com.br%2Fcheckout%3Fcupom%3DTON25 qual forma de pagamento você prefere: pix ou cartão?

## Resultado do último turno

- resposta segura: não
- bloqueios: []
- respostas rejeitadas: 0
- fluxo V3: ton_convencional
- oferta: liberada
- link: liberado

## Ferramentas do último turno

### extrair_informacoes

Argumentos:
```json
{
  "fatos": {
    "intencao": "nova_contratacao",
    "tipoCliente": "novo"
  }
}
```
Retorno:
```json
{
  "aceitos": true,
  "fatos": {
    "segmento": "padaria",
    "cidade": "Crato",
    "volumeCartaoMensal": 5000,
    "faturamentoTotal": 5000,
    "faturamentoInformado": 5000,
    "tipoCliente": "novo",
    "intencao": "nova_contratacao"
  },
  "alteracoes": [],
  "avaliacao": {
    "classificacao": {
      "perfil": "ton",
      "status": "definido",
      "faturamentoBase": 5000,
      "fonteFaturamento": "informado",
      "motivo": "faturamento_informado",
      "contraditorio": false,
      "camposFaltantes": [],
      "limite": 10000,
      "podeApresentarOferta": true
    },
    "territorio": {
      "cidadeNormalizada": "crato",
      "candidatos": [
        {
          "codigoIbge": 2304202,
          "nome": "Crato",
          "uf": "CE"
        }
      ],
      "exigeEsclarecimento": false,
      "podeCriarOportunidadeStone": true,
      "podeApresentarOferta": true,
      "camposFaltantes": [],
      "resultado": "dentro",
      "perfil": "stone",
      "municipio": {
        "codigoIbge": 2304202,
        "nome": "Crato",
        "uf": "CE"
      },
      "motivo": "municipio_no_territorio"
    },
    "intencao": {
      "tipoCliente": "novo",
      "intencao": "nova_contratacao",
      "comercial": true,
      "marcaFluxo": null,
      "canal": null,
      "podeCriarOportunidade": false,
      "podeCriarFollowupVendas": true,
      "exigeFaturamento": true,
      "exigeTerritorio": false,
      "exigeHumano": false,
      "camposFaltantes": [],
      "rota": "funil_comercial",
      "motivo": "nova_contratacao_segue_funil"
    },
    "funil": "ton",
    "estagioInicial": "novo",
    "proximaAcao": "abrir_conversa",
    "objetivoPendente": "abrir_conversa",
    "niveisPermissao": {
      "informacaoGeral": true,
      "recomendacao": true,
      "precoPublico": true,
      "oferta": true,
      "link": true,
      "execucao": true,
      "encaminhamento": false,
      "fluxo": "ton_convencional",
      "motivos": {
        "encaminhamento": "encaminhamento_nao_aplicavel"
      },
      "excecaoQualificacao": {
        "permitida": true,
        "motivo": "cliente_recusou_qualificacao_sem_perfil_stone_conhecido"
      }
    },
    "motivo": "faturamento_informado",
    "camposFaltantes": [],
    "restricoes": [
      "não_classificar_por_conta_propria",
      "não_inventar_contatos_ou_taxas",
      "não_apresentar_oferta_sem_classificação_definida",
      "não_criar_oportunidade_stone_fora_do_território",
      "não_gerar_followup_de_vendas_para_intenção_não_comercial"
    ],
    "podeApresentarOferta": true,
    "podeCriarOportunidadeStone": false,
    "canalEncaminhamento": null,
    "produtoSugerido": {
      "id": "541015e4-4f59-409c-b907-d43ec8cbb81f",
      "codigo": "t3_smart",
      "nome": "T3 Smart"
    },
    "contextoV3": {
      "versao": "v3",
      "intencao": "aquisicao_inicial",
      "fluxo": "ton_convencional",
      "marcaAtual": null,
      "marcaDesejada": null,
      "mesmoCpfTon": null,
      "fatos": {
        "nome": null,
        "segmento": "padaria",
        "cidade": "Crato",
        "uf": null,
        "negocioEmOperacao": null,
        "volumeCartaoMensal": 5000,
        "volumeCartaoProjetado": null,
        "faturamentoTotal": 5000,
        "marcaAtual": null,
        "marcaDesejada": null,
        "mesmoCpfTon": null,
        "preferenciaAtendimento": null,
        "modelo": null,
        "objecao": null,
        "estadoPedido": null,
        "acoesRealizadas": [],
        "origem": null
      },
      "origemFatos": {
        "nome": "desconhecido",
        "segmento": "declarado",
        "cidade": "declarado",
        "uf": "desconhecido",
        "negocioEmOperacao": "desconhecido",
        "volumeCartaoMensal": "declarado",
        "volumeCartaoProjetado": "desconhecido",
        "faturamentoTotal": "declarado",
        "marcaAtual": "desconhecido",
        "marcaDesejada": "desconhecido",
        "mesmoCpfTon": "desconhecido",
        "preferenciaAtendimento": "desconhecido",
        "modelo": "desconhecido",
        "objecao": "desconhecido",
        "estadoPedido": "desconhecido",
        "acoesRealizadas": "declarado",
        "origem": "desconhecido"
      },
      "objetivoPendente": "apresentar_condicao_ton",
      "perfil": "ton",
      "territorio": "dentro"
    },
    "permissoesV3": {
      "informacaoGeral": true,
      "recomendacao": true,
      "precoPublico": true,
      "oferta": true,
      "link": true,
      "execucao": true,
      "encaminhamento": false,
      "fluxo": "ton_convencional",
      "motivos": {
        "encaminhamento": "encaminhamento_nao_aplicavel"
      },
      "excecaoQualificacao": {
        "permitida": true,
        "motivo": "cliente_recusou_qualificacao_sem_perfil_stone_conhecido"
      }
    }
  }
}
```
Erro: nenhum

### consultar_regras_comerciais

Argumentos:
```json
{}
```
Retorno:
```json
{
  "classificacao": {
    "perfil": "ton",
    "status": "definido",
    "faturamentoBase": 5000,
    "fonteFaturamento": "informado",
    "motivo": "faturamento_informado",
    "contraditorio": false,
    "camposFaltantes": [],
    "limite": 10000,
    "podeApresentarOferta": true
  },
  "territorio": {
    "cidadeNormalizada": "crato",
    "candidatos": [
      {
        "codigoIbge": 2304202,
        "nome": "Crato",
        "uf": "CE"
      }
    ],
    "exigeEsclarecimento": false,
    "podeCriarOportunidadeStone": true,
    "podeApresentarOferta": true,
    "camposFaltantes": [],
    "resultado": "dentro",
    "perfil": "stone",
    "municipio": {
      "codigoIbge": 2304202,
      "nome": "Crato",
      "uf": "CE"
    },
    "motivo": "municipio_no_territorio"
  },
  "intencao": {
    "tipoCliente": "novo",
    "intencao": "nova_contratacao",
    "comercial": true,
    "marcaFluxo": null,
    "canal": null,
    "podeCriarOportunidade": false,
    "podeCriarFollowupVendas": true,
    "exigeFaturamento": true,
    "exigeTerritorio": false,
    "exigeHumano": false,
    "camposFaltantes": [],
    "rota": "funil_comercial",
    "motivo": "nova_contratacao_segue_funil"
  },
  "funil": "ton",
  "estagioInicial": "novo",
  "proximaAcao": "abrir_conversa",
  "objetivoPendente": "abrir_conversa",
  "niveisPermissao": {
    "informacaoGeral": true,
    "recomendacao": true,
    "precoPublico": true,
    "oferta": true,
    "link": true,
    "execucao": true,
    "encaminhamento": false,
    "fluxo": "ton_convencional",
    "motivos": {
      "encaminhamento": "encaminhamento_nao_aplicavel"
    },
    "excecaoQualificacao": {
      "permitida": true,
      "motivo": "cliente_recusou_qualificacao_sem_perfil_stone_conhecido"
    }
  },
  "motivo": "faturamento_informado",
  "camposFaltantes": [],
  "restricoes": [
    "não_classificar_por_conta_propria",
    "não_inventar_contatos_ou_taxas",
    "não_apresentar_oferta_sem_classificação_definida",
    "não_criar_oportunidade_stone_fora_do_território",
    "não_gerar_followup_de_vendas_para_intenção_não_comercial"
  ],
  "podeApresentarOferta": true,
  "podeCriarOportunidadeStone": false,
  "canalEncaminhamento": null,
  "produtoSugerido": {
    "id": "541015e4-4f59-409c-b907-d43ec8cbb81f",
    "codigo": "t3_smart",
    "nome": "T3 Smart"
  },
  "contextoV3": {
    "versao": "v3",
    "intencao": "aquisicao_inicial",
    "fluxo": "ton_convencional",
    "marcaAtual": null,
    "marcaDesejada": null,
    "mesmoCpfTon": null,
    "fatos": {
      "nome": null,
      "segmento": "padaria",
      "cidade": "Crato",
      "uf": null,
      "negocioEmOperacao": null,
      "volumeCartaoMensal": 5000,
      "volumeCartaoProjetado": null,
      "faturamentoTotal": 5000,
      "marcaAtual": null,
      "marcaDesejada": null,
      "mesmoCpfTon": null,
      "preferenciaAtendimento": null,
      "modelo": null,
      "objecao": null,
      "estadoPedido": null,
      "acoesRealizadas": [],
      "origem": null
    },
    "origemFatos": {
      "nome": "desconhecido",
      "segmento": "declarado",
      "cidade": "declarado",
      "uf": "desconhecido",
      "negocioEmOperacao": "desconhecido",
      "volumeCartaoMensal": "declarado",
      "volumeCartaoProjetado": "desconhecido",
      "faturamentoTotal": "declarado",
      "marcaAtual": "desconhecido",
      "marcaDesejada": "desconhecido",
      "mesmoCpfTon": "desconhecido",
      "preferenciaAtendimento": "desconhecido",
      "modelo": "desconhecido",
      "objecao": "desconhecido",
      "estadoPedido": "desconhecido",
      "acoesRealizadas": "declarado",
      "origem": "desconhecido"
    },
    "objetivoPendente": "apresentar_condicao_ton",
    "perfil": "ton",
    "territorio": "dentro"
  },
  "permissoesV3": {
    "informacaoGeral": true,
    "recomendacao": true,
    "precoPublico": true,
    "oferta": true,
    "link": true,
    "execucao": true,
    "encaminhamento": false,
    "fluxo": "ton_convencional",
    "motivos": {
      "encaminhamento": "encaminhamento_nao_aplicavel"
    },
    "excecaoQualificacao": {
      "permitida": true,
      "motivo": "cliente_recusou_qualificacao_sem_perfil_stone_conhecido"
    }
  }
}
```
Erro: nenhum

### consultar_produtos

Argumentos:
```json
{}
```
Retorno:
```json
{
  "produtos": [
    {
      "id": "541015e4-4f59-409c-b907-d43ec8cbb81f",
      "codigo": "t3_smart",
      "marca": "ton",
      "nome": "T3 Smart",
      "descricao": null,
      "caracteristicas": [],
      "beneficios": []
    },
    {
      "id": "bfa7ff75-14a1-424e-93c1-aa083011a66a",
      "codigo": "t3",
      "marca": "ton",
      "nome": "T3",
      "descricao": null,
      "caracteristicas": [],
      "beneficios": []
    },
    {
      "id": "f5044aac-5df4-489a-b411-b46eb4ab079c",
      "codigo": "t2",
      "marca": "ton",
      "nome": "T2",
      "descricao": null,
      "caracteristicas": [],
      "beneficios": []
    },
    {
      "id": "471efad6-7035-434a-9aae-7d156835eb53",
      "codigo": "t1",
      "marca": "ton",
      "nome": "T1",
      "descricao": null,
      "caracteristicas": [],
      "beneficios": []
    }
  ],
  "nivel": "informacao_geral",
  "aviso": "use apenas para explicar características e benefícios; preços, taxas e links exigem elegibilidade"
}
```
Erro: nenhum

### consultar_ofertas_e_taxas

Argumentos:
```json
{}
```
Retorno:
```json
{
  "fonte": "condicoes_fluxo_v3",
  "ofertas": [
    {
      "id": "e137cb05-2b06-402a-a6cd-8567a7aef305",
      "condicaoId": "e137cb05-2b06-402a-a6cd-8567a7aef305",
      "versao": 1,
      "produto": "T3 Smart",
      "produtoId": "541015e4-4f59-409c-b907-d43ec8cbb81f",
      "codigo": "t3_smart",
      "marca": "ton",
      "valorTabela": 194.88,
      "descontoPercentual": 25,
      "valorDesconto": 48.72,
      "valorFinal": 146.16,
      "parcelasMax": 12,
      "freteGratis": false,
      "prazoMinDias": null,
      "prazoMaxDias": null,
      "link": "https://ton.com.br/checkout/cart?userLag=tonmega_tier&userAnticipation=0&fbp=fb.1.1700000000000.1234567890123456789&utm_source=parceiro&utm_campaign=342&redirect=https%3A%2F%2Fton.com.br%2Fcheckout%3Fcupom%3DTON25",
      "linkDisponivel": true,
      "simulacao": true
    }
  ],
  "taxas": [],
  "aviso": "fonte única V3: condições publicadas; ofertas legadas não são misturadas neste fluxo"
}
```
Erro: nenhum

### consultar_preco_publico

Argumentos:
```json
{
  "produto": "T3 Smart"
}
```
Retorno:
```json
{
  "produto": "T3 Smart",
  "codigo": "t3_smart",
  "valorTabela": 194.88,
  "descontoPercentual": 25,
  "valorDesconto": 48.72,
  "valorFinal": 146.16,
  "parcelasMax": 12,
  "linkDisponivel": true,
  "fonte": "condicao_v3:e137cb05-2b06-402a-a6cd-8567a7aef305:v1",
  "simulacao": true,
  "aviso": "condição V3 autorizada; apresente somente os valores retornados e confirme o meio de pagamento"
}
```
Erro: nenhum

### obter_link_ton

Argumentos:
```json
{
  "produto": "T3 Smart",
  "meio": "pix",
  "fluxo": "ton_convencional"
}
```
Retorno:
```json
{
  "url": "https://ton.com.br/checkout/cart?userLag=tonmega_tier&userAnticipation=0&fbp=fb.1.1700000000000.1234567890123456789&utm_source=parceiro&utm_campaign=342&redirect=https%3A%2F%2Fton.com.br%2Fcheckout%3Fcupom%3DTON25",
  "fonte": "condicao_v3:e137cb05-2b06-402a-a6cd-8567a7aef305:v1",
  "meio": "pix",
  "fluxo": "ton_convencional",
  "simulacao": true,
  "efeitoExterno": false
}
```
Erro: nenhum

