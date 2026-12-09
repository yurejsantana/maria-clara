import { query } from '../client';

export interface CupomRow {
  id: string;
  oferta_id: string;
  codigo: string;
  tipo: string;
  valor: string;
  vigencia_inicio: string | null;
  vigencia_fim: string | null;
  limite_usos: number | null;
  usos: number;
  estado: string;
  descricao: string | null;
  criado_em: Date;
  atualizado_em: Date;
}

const COLUNAS = `id, oferta_id, codigo, tipo, valor, vigencia_inicio, vigencia_fim,
  limite_usos, usos, estado, descricao, criado_em, atualizado_em`;

export async function listar(ofertaId?: string): Promise<CupomRow[]> {
  const resultado = await query<CupomRow>(
    `select ${COLUNAS} from cupons
     ${ofertaId ? 'where oferta_id = $1' : ''}
     order by criado_em desc`,
    ofertaId ? [ofertaId] : [],
  );
  return resultado.rows;
}

export async function criar(dados: {
  ofertaId: string;
  codigo: string;
  tipo: string;
  valor: number;
  vigenciaInicio?: string | null;
  vigenciaFim?: string | null;
  limiteUsos?: number | null;
  estado?: string;
  descricao?: string | null;
}): Promise<CupomRow> {
  const resultado = await query<CupomRow>(
    `insert into cupons (oferta_id, codigo, tipo, valor, vigencia_inicio, vigencia_fim,
       limite_usos, estado, descricao)
     values ($1, upper($2), $3, $4, $5, $6, $7, $8, $9)
     returning ${COLUNAS}`,
    [
      dados.ofertaId, dados.codigo, dados.tipo, dados.valor,
      dados.vigenciaInicio ?? null, dados.vigenciaFim ?? null,
      dados.limiteUsos ?? null, dados.estado ?? 'rascunho', dados.descricao ?? null,
    ],
  );
  return resultado.rows[0]!;
}

export async function atualizar(
  id: string,
  dados: Partial<{
    codigo: string;
    tipo: string;
    valor: number;
    vigenciaInicio: string | null;
    vigenciaFim: string | null;
    limiteUsos: number | null;
    estado: string;
    descricao: string | null;
  }>,
): Promise<CupomRow | null> {
  const resultado = await query<CupomRow>(
    `update cupons set
       codigo = coalesce(upper($2), codigo),
       tipo = coalesce($3::tipo_desconto_cupom, tipo),
       valor = coalesce($4, valor),
       vigencia_inicio = case when $5::boolean then $6::date else vigencia_inicio end,
       vigencia_fim = case when $7::boolean then $8::date else vigencia_fim end,
       limite_usos = case when $9::boolean then $10 else limite_usos end,
       estado = coalesce($11::estado_publicacao, estado),
       descricao = case when $12::boolean then $13 else descricao end
     where id = $1
     returning ${COLUNAS}`,
    [
      id, dados.codigo ?? null, dados.tipo ?? null, dados.valor ?? null,
      dados.vigenciaInicio !== undefined, dados.vigenciaInicio ?? null,
      dados.vigenciaFim !== undefined, dados.vigenciaFim ?? null,
      dados.limiteUsos !== undefined, dados.limiteUsos ?? null,
      dados.estado ?? null,
      dados.descricao !== undefined, dados.descricao ?? null,
    ],
  );
  return resultado.rows[0] ?? null;
}

export async function excluir(id: string): Promise<boolean> {
  const resultado = await query('delete from cupons where id = $1', [id]);
  return (resultado.rowCount ?? 0) > 0;
}

export async function buscarPorCodigo(codigo: string): Promise<CupomRow | null> {
  const resultado = await query<CupomRow>(
    `select ${COLUNAS} from cupons where upper(codigo) = upper($1)`,
    [codigo],
  );
  return resultado.rows[0] ?? null;
}
