import { query } from '../client';

export interface ConfiguracaoRow {
  chave: string;
  valor: unknown;
  categoria: string;
  descricao: string | null;
  atualizado_em: Date;
}

const COLUNAS = 'chave, valor, categoria, descricao, atualizado_em';

export async function listar(categoria?: string): Promise<ConfiguracaoRow[]> {
  const resultado = categoria
    ? await query<ConfiguracaoRow>(
        `select ${COLUNAS} from configuracoes where categoria = $1 order by categoria, chave`,
        [categoria],
      )
    : await query<ConfiguracaoRow>(
        `select ${COLUNAS} from configuracoes order by categoria, chave`,
      );

  return resultado.rows;
}

export async function buscar(chave: string): Promise<ConfiguracaoRow | null> {
  const resultado = await query<ConfiguracaoRow>(
    `select ${COLUNAS} from configuracoes where chave = $1`,
    [chave],
  );
  return resultado.rows[0] ?? null;
}

export async function atualizar(
  chave: string,
  valor: unknown,
  perfilId: string,
): Promise<ConfiguracaoRow | null> {
  const resultado = await query<ConfiguracaoRow>(
    `update configuracoes
     set valor = $2::jsonb, atualizado_por = $3, atualizado_em = now()
     where chave = $1
     returning ${COLUNAS}`,
    [chave, JSON.stringify(valor), perfilId],
  );
  return resultado.rows[0] ?? null;
}
