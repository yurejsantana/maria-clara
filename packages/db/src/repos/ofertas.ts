import type { PoolClient } from 'pg';
import { query, withTransaction } from '../client';

export interface OfertaRow {
  id: string;
  produto_id: string;
  valor_tabela: string;
  desconto_percentual: string;
  valor_final: string;
  parcelas_max: number;
  link_contratacao: string | null;
  cupom: string | null;
  vigencia_inicio: string | null;
  vigencia_fim: string | null;
  estado: string;
  ativo: boolean;
  criado_em: Date;
  atualizado_em: Date;
}

export interface VersaoRow {
  id: string;
  oferta_id: string;
  versao: number;
  dados: Record<string, unknown>;
  valor_final: string;
  criada_em: Date;
}

const COLUNAS = `id, produto_id, valor_tabela, desconto_percentual, valor_final,
  parcelas_max, link_contratacao, cupom, vigencia_inicio, vigencia_fim,
  estado, ativo, criado_em, atualizado_em`;

export async function listar(produtoId?: string): Promise<(OfertaRow & { produto_nome: string; produto_codigo: string })[]> {
  const resultado = await query<OfertaRow & { produto_nome: string; produto_codigo: string }>(
    `select o.${COLUNAS.split(', ').map((c) => c.trim()).join(', o.')}, p.nome as produto_nome, p.codigo as produto_codigo
     from ofertas o join produtos p on p.id = o.produto_id
     ${produtoId ? 'where o.produto_id = $1' : ''}
     order by p.prioridade, o.criado_em desc`,
    produtoId ? [produtoId] : [],
  );
  return resultado.rows;
}

export async function buscar(id: string): Promise<OfertaRow | null> {
  const resultado = await query<OfertaRow>(`select ${COLUNAS} from ofertas where id = $1`, [id]);
  return resultado.rows[0] ?? null;
}

export async function criar(dados: {
  produtoId: string;
  valorTabela: number;
  descontoPercentual?: number;
  parcelasMax?: number;
  linkContratacao?: string | null;
  cupom?: string | null;
  vigenciaInicio?: string | null;
  vigenciaFim?: string | null;
  estado?: string;
}): Promise<OfertaRow> {
  const resultado = await query<OfertaRow>(
    `insert into ofertas (produto_id, valor_tabela, desconto_percentual, parcelas_max,
       link_contratacao, cupom, vigencia_inicio, vigencia_fim, estado)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     returning ${COLUNAS}`,
    [
      dados.produtoId,
      dados.valorTabela,
      dados.descontoPercentual ?? 0,
      dados.parcelasMax ?? 12,
      dados.linkContratacao ?? null,
      dados.cupom ?? null,
      dados.vigenciaInicio ?? null,
      dados.vigenciaFim ?? null,
      dados.estado ?? 'rascunho',
    ],
  );
  return resultado.rows[0]!;
}

export async function atualizar(
  id: string,
  dados: Partial<{
    valorTabela: number;
    descontoPercentual: number;
    parcelasMax: number;
    linkContratacao: string | null;
    cupom: string | null;
    vigenciaInicio: string | null;
    vigenciaFim: string | null;
    estado: string;
  }>,
): Promise<OfertaRow | null> {
  const resultado = await query<OfertaRow>(
    `update ofertas set
       valor_tabela = coalesce($2, valor_tabela),
       desconto_percentual = coalesce($3, desconto_percentual),
       parcelas_max = coalesce($4, parcelas_max),
       link_contratacao = case when $5::boolean then $6 else link_contratacao end,
       cupom = case when $7::boolean then $8 else cupom end,
       vigencia_inicio = case when $9::boolean then $10::date else vigencia_inicio end,
       vigencia_fim = case when $11::boolean then $12::date else vigencia_fim end,
       estado = coalesce($13::estado_publicacao, estado)
     where id = $1
     returning ${COLUNAS}`,
    [
      id,
      dados.valorTabela ?? null,
      dados.descontoPercentual ?? null,
      dados.parcelasMax ?? null,
      dados.linkContratacao !== undefined,
      dados.linkContratacao ?? null,
      dados.cupom !== undefined,
      dados.cupom ?? null,
      dados.vigenciaInicio !== undefined,
      dados.vigenciaInicio ?? null,
      dados.vigenciaFim !== undefined,
      dados.vigenciaFim ?? null,
      dados.estado ?? null,
    ],
  );
  return resultado.rows[0] ?? null;
}

async function congelarVersao(
  client: PoolClient,
  ofertaId: string,
  perfilId: string | null,
): Promise<VersaoRow> {
  const { rows } = await client.query<OfertaRow & { produto_nome: string; produto_codigo: string }>(
    `select o.*, p.nome as produto_nome, p.codigo as produto_codigo
     from ofertas o join produtos p on p.id = o.produto_id
     where o.id = $1 for update`,
    [ofertaId],
  );
  const oferta = rows[0];
  if (!oferta) {
    throw new Error('Oferta não encontrada para versionamento');
  }

  const cupons = await client.query(
    'select codigo, tipo, valor, vigencia_inicio, vigencia_fim from cupons where oferta_id = $1 and estado = $2',
    [ofertaId, 'publicado'],
  );
  const proxima = await client.query<{ versao: number }>(
    'select coalesce(max(versao), 0) + 1 as versao from ofertas_versoes where oferta_id = $1',
    [ofertaId],
  );

  const dados = {
    oferta: {
      id: oferta.id,
      produtoId: oferta.produto_id,
      produtoCodigo: oferta.produto_codigo,
      produtoNome: oferta.produto_nome,
      valorTabela: oferta.valor_tabela,
      descontoPercentual: oferta.desconto_percentual,
      valorFinal: oferta.valor_final,
      parcelasMax: oferta.parcelas_max,
      linkContratacao: oferta.link_contratacao,
      cupom: oferta.cupom,
      vigenciaInicio: oferta.vigencia_inicio,
      vigenciaFim: oferta.vigencia_fim,
    },
    cupons: cupons.rows,
    congeladaEm: new Date().toISOString(),
  };

  const inserida = await client.query<VersaoRow>(
    `insert into ofertas_versoes (oferta_id, versao, dados, valor_final, criada_por)
     values ($1, $2, $3::jsonb, $4, $5)
     returning id, oferta_id, versao, dados, valor_final, criada_em`,
    [ofertaId, proxima.rows[0]!.versao, JSON.stringify(dados), oferta.valor_final, perfilId],
  );
  return inserida.rows[0]!;
}

/** Publica a oferta e congela um retrato imutável das condições apresentadas. */
export async function publicar(id: string, perfilId: string | null): Promise<{ oferta: OfertaRow; versao: VersaoRow }> {
  return withTransaction(async (client) => {
    const atualizada = await client.query<OfertaRow>(
      `update ofertas set estado = 'publicado' where id = $1 returning ${COLUNAS}`,
      [id],
    );
    const oferta = atualizada.rows[0];
    if (!oferta) {
      throw new Error('Oferta não encontrada');
    }
    const versao = await congelarVersao(client, id, perfilId);
    return { oferta, versao };
  });
}

export async function definirEstado(
  id: string,
  estado: 'rascunho' | 'publicado' | 'inativo',
  perfilId: string | null,
): Promise<OfertaRow | null> {
  if (estado === 'publicado') {
    const { oferta } = await publicar(id, perfilId);
    return oferta;
  }
  const resultado = await query<OfertaRow>(
    `update ofertas set estado = $2 where id = $1 returning ${COLUNAS}`,
    [id, estado],
  );
  return resultado.rows[0] ?? null;
}

export async function versoes(ofertaId: string): Promise<VersaoRow[]> {
  const resultado = await query<VersaoRow>(
    `select id, oferta_id, versao, dados, valor_final, criada_em
     from ofertas_versoes where oferta_id = $1 order by versao desc`,
    [ofertaId],
  );
  return resultado.rows;
}
