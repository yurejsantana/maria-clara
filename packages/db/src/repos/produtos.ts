import { query } from '../client';

export interface ProdutoRow {
  id: string;
  codigo: string;
  marca: string;
  nome: string;
  descricao: string | null;
  caracteristicas: string[];
  beneficios: string[];
  prioridade: number;
  ativo: boolean;
  criado_em: Date;
  atualizado_em: Date;
}

export interface MidiaRow {
  id: string;
  produto_id: string;
  tipo: string;
  caminho: string;
  url: string | null;
  texto_alt: string | null;
  ordem: number;
  oficial: boolean;
  criado_em: Date;
}

const COLUNAS = `id, codigo, marca, nome, descricao, caracteristicas, beneficios,
  prioridade, ativo, criado_em, atualizado_em`;

export async function listar(incluirInativos = true): Promise<ProdutoRow[]> {
  const resultado = await query<ProdutoRow>(
    `select ${COLUNAS} from produtos
     ${incluirInativos ? '' : 'where ativo'}
     order by prioridade, nome`,
  );
  return resultado.rows;
}

export async function buscar(id: string): Promise<ProdutoRow | null> {
  const resultado = await query<ProdutoRow>(`select ${COLUNAS} from produtos where id = $1`, [id]);
  return resultado.rows[0] ?? null;
}

export async function criar(dados: {
  codigo: string;
  marca: string;
  nome: string;
  descricao?: string | null;
  caracteristicas?: string[];
  beneficios?: string[];
  prioridade?: number;
  ativo?: boolean;
}): Promise<ProdutoRow> {
  const resultado = await query<ProdutoRow>(
    `insert into produtos (codigo, marca, nome, descricao, caracteristicas, beneficios, prioridade, ativo)
     values ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8)
     returning ${COLUNAS}`,
    [
      dados.codigo,
      dados.marca,
      dados.nome,
      dados.descricao ?? null,
      JSON.stringify(dados.caracteristicas ?? []),
      JSON.stringify(dados.beneficios ?? []),
      dados.prioridade ?? 100,
      dados.ativo ?? true,
    ],
  );
  return resultado.rows[0]!;
}

export async function atualizar(
  id: string,
  dados: Partial<{
    codigo: string;
    marca: string;
    nome: string;
    descricao: string | null;
    caracteristicas: string[];
    beneficios: string[];
    prioridade: number;
    ativo: boolean;
  }>,
): Promise<ProdutoRow | null> {
  const resultado = await query<ProdutoRow>(
    `update produtos set
       codigo = coalesce($2, codigo),
       marca = coalesce($3::marca, marca),
       nome = coalesce($4, nome),
       descricao = case when $5::boolean then $6 else descricao end,
       caracteristicas = coalesce($7::jsonb, caracteristicas),
       beneficios = coalesce($8::jsonb, beneficios),
       prioridade = coalesce($9, prioridade),
       ativo = coalesce($10, ativo)
     where id = $1
     returning ${COLUNAS}`,
    [
      id,
      dados.codigo ?? null,
      dados.marca ?? null,
      dados.nome ?? null,
      dados.descricao !== undefined,
      dados.descricao ?? null,
      dados.caracteristicas !== undefined ? JSON.stringify(dados.caracteristicas) : null,
      dados.beneficios !== undefined ? JSON.stringify(dados.beneficios) : null,
      dados.prioridade ?? null,
      dados.ativo ?? null,
    ],
  );
  return resultado.rows[0] ?? null;
}

export async function excluir(id: string): Promise<boolean> {
  const resultado = await query('delete from produtos where id = $1', [id]);
  return (resultado.rowCount ?? 0) > 0;
}

export async function listarMidias(produtoId: string): Promise<MidiaRow[]> {
  const resultado = await query<MidiaRow>(
    `select id, produto_id, tipo, caminho, url, texto_alt, ordem, oficial, criado_em
     from produto_midias where produto_id = $1 order by ordem, criado_em`,
    [produtoId],
  );
  return resultado.rows;
}

export async function criarMidia(dados: {
  produtoId: string;
  tipo: string;
  caminho: string;
  url?: string | null;
  textoAlt?: string | null;
  ordem?: number;
}): Promise<MidiaRow> {
  const resultado = await query<MidiaRow>(
    `insert into produto_midias (produto_id, tipo, caminho, url, texto_alt, ordem, oficial)
     values ($1, $2, $3, $4, $5, $6, true)
     returning id, produto_id, tipo, caminho, url, texto_alt, ordem, oficial, criado_em`,
    [dados.produtoId, dados.tipo, dados.caminho, dados.url ?? null, dados.textoAlt ?? null, dados.ordem ?? 1],
  );
  return resultado.rows[0]!;
}

export async function excluirMidia(produtoId: string, midiaId: string): Promise<boolean> {
  const resultado = await query(
    'delete from produto_midias where id = $1 and produto_id = $2',
    [midiaId, produtoId],
  );
  return (resultado.rowCount ?? 0) > 0;
}

export async function listarTodasMidias(): Promise<MidiaRow[]> {
  const resultado = await query<MidiaRow>(
    `select id, produto_id, tipo, caminho, url, texto_alt, ordem, oficial, criado_em
     from produto_midias order by produto_id, ordem, criado_em`,
  );
  return resultado.rows;
}
