import { query } from '../client';

export interface HistoricoRow {
  id: string;
  acao: string;
  entidade: string;
  entidade_id: string | null;
  dados: Record<string, unknown>;
  criado_em: Date;
  autor: string | null;
}

export async function listar(opcoes: { entidade?: string; limite?: number } = {}): Promise<HistoricoRow[]> {
  const limite = Math.min(Math.max(opcoes.limite ?? 50, 1), 200);
  const resultado = await query<HistoricoRow>(
    `select id::text, acao, entidade, entidade_id, dados, criado_em, autor
     from historico_comercial
     ${opcoes.entidade ? 'where entidade = $2' : ''}
     limit $1`,
    opcoes.entidade ? [limite, opcoes.entidade] : [limite],
  );
  return resultado.rows;
}
