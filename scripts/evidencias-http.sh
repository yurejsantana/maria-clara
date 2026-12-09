#!/usr/bin/env bash
# Fluxo HTTP da Etapa 1 contra a API compilada em localhost:8787.
set -u
BASE="http://localhost:8787"
EMAIL="${ADMIN_EMAIL:-admin@maria.local}"
SENHA="${ADMIN_PASSWORD:-troque-esta-senha}"

TOKEN=$(curl -s -X POST "$BASE/api/v1/auth/login" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"senha\":\"$SENHA\"}" | jq -r .token)

mostrar() {
  local titulo="$1" metodo="$2" rota="$3" corpo="${4:-}"
  echo "### $titulo"
  if [ -n "$corpo" ]; then
    curl -s -w '\nHTTP %{http_code}\n' -X "$metodo" "$BASE$rota" \
      -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' -d "$corpo"
  else
    curl -s -w '\nHTTP %{http_code}\n' -X "$metodo" "$BASE$rota" \
      -H "authorization: Bearer $TOKEN"
  fi
  echo
}

SUFIXO=$(date +%s)
CODIGO="evidencia_$SUFIXO"
PLANO="Evidência $SUFIXO"

echo "Maria Clara — evidências HTTP da Etapa 1"
echo "Base: $BASE"
echo "Data: $(date -Iseconds)"
echo

mostrar "Login do administrador" POST /api/v1/auth/login \
  "{\"email\":\"$EMAIL\",\"senha\":\"$SENHA\"}" | sed -E 's/("token":")[^"]+/\1<omitido>/'

mostrar "Produtos do catálogo" GET /api/v1/produtos

mostrar "Faixas de faturamento" GET /api/v1/faixas

mostrar "Criar produto" POST /api/v1/produtos \
  "{\"codigo\":\"$CODIGO\",\"marca\":\"ton\",\"nome\":\"Produto evidência\",\"prioridade\":9,\"caracteristicas\":[\"característica de teste\"],\"beneficios\":[\"benefício de teste\"]}"

PRODUTO_ID=$(curl -s "$BASE/api/v1/produtos" -H "authorization: Bearer $TOKEN" \
  | jq -r --arg codigo "$CODIGO" '.produtos[] | select(.codigo == $codigo) | .id' | head -1)
echo "produto criado: $PRODUTO_ID"
echo

mostrar "Editar produto" PUT "/api/v1/produtos/$PRODUTO_ID" \
  "{\"nome\":\"Produto evidência editado\",\"prioridade\":9}"

mostrar "Desativar produto" PATCH "/api/v1/produtos/$PRODUTO_ID/ativo" \
  '{"ativo":false}'

mostrar "Oferta sem link não publica" POST /api/v1/ofertas \
  "{\"produtoId\":\"$PRODUTO_ID\",\"valorTabela\":100,\"descontoPercentual\":25}"
OFERTA_ID=$(curl -s "$BASE/api/v1/produtos" -H "authorization: Bearer $TOKEN" \
  | jq -r --arg id "$PRODUTO_ID" '.produtos[] | select(.id == $id) | .ofertas[0].id')
mostrar "Publicação rejeitada por falta de link" PATCH "/api/v1/ofertas/$OFERTA_ID/estado" \
  '{"estado":"publicado"}'

mostrar "Editar oferta com link" PUT "/api/v1/ofertas/$OFERTA_ID" \
  '{"linkContratacao":"https://exemplo.invalid/contratar"}'
mostrar "Publicar oferta" PATCH "/api/v1/ofertas/$OFERTA_ID/estado" \
  '{"estado":"publicado"}'
mostrar "Versões congeladas da oferta" GET "/api/v1/ofertas/$OFERTA_ID/versoes"

mostrar "Calculadora 1000 a 1,99%" POST /api/v1/calculadora/taxa \
  '{"valor":1000,"percentual":1.99}'

mostrar "Taxa sobreposta é rejeitada" POST /api/v1/taxas \
  '{"plano":"Ton Mega+","bandeira":"visa_mastercard","prazo":"um_dia_util","modalidade":"debito","parcelas":1,"periodo":"promocional","percentual":1,"vigenciaInicio":"2026-12-08","fonte":"evidência"}'

CSV="plano;bandeira;prazo;modalidade;parcelas;periodo;percentual;vigencia_inicio;vigencia_fim;promocao_inicio;promocao_fim;fonte;estado\n$PLANO;visa_mastercard;um_dia_util;debito;1;promocional;1.11;2027-03-01;;;;evidência;rascunho\n$PLANO;visa_mastercard;um_dia_util;debito;1;promocional;;2027-03-01;;;;evidência;rascunho"
mostrar "Importação CSV parcial" POST /api/v1/taxas/import "{\"csv\":\"$CSV\"}"

mostrar "Parâmetro fora do limite" PUT /api/v1/configuracoes/ia.temperatura \
  '{"valor":9}'

mostrar "Histórico comercial" GET "/api/v1/historico-comercial?limite=10"

echo "### Limpeza das linhas de evidência"
psql "${DATABASE_URL:-postgres://maria_clara:maria_clara@localhost:5432/maria_clara_dev}" -q -c \
  "delete from ofertas_versoes where oferta_id in (select id from ofertas where produto_id = '$PRODUTO_ID'); delete from taxas where plano = '$PLANO'; delete from ofertas where produto_id = '$PRODUTO_ID'; delete from produtos where id = '$PRODUTO_ID';"
echo "linhas de evidência removidas"
