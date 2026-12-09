import { query } from '../client';

export interface FaixaRow {
  id: string;
  rotulo: string;
  minimo: string;
  maximo: string | null;
  perfil_sugerido: string;
  ordem: number;
}

export async function listar(): Promise<FaixaRow[]> {
  const { rows } = await query<FaixaRow>(
    'select id, rotulo, minimo, maximo, perfil_sugerido, ordem from faixas_faturamento order by ordem',
  );
  return rows;
}
