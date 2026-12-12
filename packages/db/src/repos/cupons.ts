import { query } from '../client';

export interface CupomRow {
  id: string;
  oferta_id: string | null;
  produto_id: string | null;
  condicao_id: string | null;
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

const COLUNAS = `id, oferta_id, produto_id, condicao_id, codigo, tipo, valor, vigencia_inicio, vigencia_fim,
  limite_usos, usos, estado, descricao, criado_em, atualizado_em`;

export async function listar(filtro?: string | { ofertaId?: string; produtoId?: string; condicaoId?: string }): Promise<CupomRow[]> {
  if (!filtro) {
    const resultado = await query<CupomRow>(`select ${COLUNAS} from cupons order by criado_em desc`);
    return resultado.rows;
  }
  if (typeof filtro === 'string') {
    const resultado = await query<CupomRow>(
      `select ${COLUNAS} from cupons where oferta_id = $1 order by criado_em desc`,
      [filtro],
    );
    return resultado.rows;
  }
  const clausulas: string[] = [];
  const params: unknown[] = [];
  if (filtro.ofertaId) {
    params.push(filtro.ofertaId);
    clausulas.push(`oferta_id = $${params.length}`);
  }
  if (filtro.produtoId) {
    params.push(filtro.produtoId);
    clausulas.push(`produto_id = $${params.length}`);
  }
  if (filtro.condicaoId) {
    params.push(filtro.condicaoId);
    clausulas.push(`condicao_id = $${params.length}`);
  }
  const where = clausulas.length ? `where ${clausulas.join(' and ')}` : '';
  const resultado = await query<CupomRow>(`select ${COLUNAS} from cupons ${where} order by criado_em desc`, params);
  return resultado.rows;
}

export async function criar(dados: {
  ofertaId?: string | null;
  produtoId?: string | null;
  condicaoId?: string | null;
  codigo: string;
  tipo: string;
  valor: number;
  vigenciaInicio?: string | null;
  vigenciaFim?: string | null;
  limiteUsos?: number | null;
  estado?: string;
  descricao?: string | null;
}): Promise<CupomRow> {
  let produtoId = dados.produtoId ?? null;
  if (!produtoId && dados.ofertaId) {
    const of = await query<{ produto_id: string }>('select produto_id from ofertas where id = $1', [dados.ofertaId]);
    produtoId = of.rows[0]?.produto_id ?? null;
  }
  if (!produtoId && dados.condicaoId) {
    const cc = await query<{ produto_id: string }>('select produto_id from catalogo_condicoes where id = $1', [dados.condicaoId]);
    produtoId = cc.rows[0]?.produto_id ?? null;
  }
  const resultado = await query<CupomRow>(
    `insert into cupons (oferta_id, produto_id, condicao_id, codigo, tipo, valor, vigencia_inicio, vigencia_fim,
       limite_usos, estado, descricao)
     values ($1, $2, $3, upper($4), $5, $6, $7, $8, $9, $10, $11)
     returning ${COLUNAS}`,
    [
      dados.ofertaId ?? null, produtoId, dados.condicaoId ?? null, dados.codigo, dados.tipo, dados.valor,
      dados.vigenciaInicio ?? null, dados.vigenciaFim ?? null,
      dados.limiteUsos ?? null, dados.estado ?? 'rascunho', dados.descricao ?? null,
    ],
  );
  return resultado.rows[0]!;
}

export async function atualizar(
  id: string,
  dados: Partial<{
    produtoId: string | null;
    condicaoId: string | null;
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
       descricao = case when $12::boolean then $13 else descricao end,
       condicao_id = case when $14::boolean then $15::uuid else condicao_id end
     where id = $1
     returning ${COLUNAS}`,
    [
      id, dados.codigo ?? null, dados.tipo ?? null, dados.valor ?? null,
      dados.vigenciaInicio !== undefined, dados.vigenciaInicio ?? null,
      dados.vigenciaFim !== undefined, dados.vigenciaFim ?? null,
      dados.limiteUsos !== undefined, dados.limiteUsos ?? null,
      dados.estado ?? null,
      dados.descricao !== undefined, dados.descricao ?? null,
      dados.condicaoId !== undefined, dados.condicaoId ?? null,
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
